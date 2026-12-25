package main

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/mattermost/mattermost/server/public/model"
)

func request(t *testing.T, p *Plugin, method, path, userID string) *httptest.ResponseRecorder {
	t.Helper()

	r := httptest.NewRequest(method, "http://example.com"+path, nil)
	if userID != "" {
		r.Header.Set(userIDHeader, userID)
	}

	w := httptest.NewRecorder()
	p.ServeHTTP(nil, w, r)
	return w
}

func TestServeHTTPRequiresALoggedInUser(t *testing.T) {
	p, _ := newTestPlugin(t, "")

	for _, path := range []string{"/me", "/threads/" + model.NewId() + "/lock"} {
		if rec := request(t, p, http.MethodPost, path, ""); rec.Code != http.StatusUnauthorized {
			t.Errorf("POST %s without a user: status %d, want %d", path, rec.Code, http.StatusUnauthorized)
		}
	}
}

func TestServeHTTPUnknownRoutes(t *testing.T) {
	root := makePost(nil)
	p, _ := newTestPlugin(t, "", root)

	tests := []struct {
		name   string
		method string
		path   string
	}{
		{"nothing", http.MethodPost, "/"},
		{"another resource", http.MethodPost, "/posts/" + root.Id + "/lock"},
		{"a lock that is not a POST", http.MethodGet, "/threads/" + root.Id + "/lock"},
		{"another action", http.MethodPost, "/threads/" + root.Id + "/freeze"},
		{"a malformed id", http.MethodPost, "/threads/not-an-id/lock"},
		{"no action", http.MethodPost, "/threads/" + root.Id},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if rec := request(t, p, tt.method, tt.path, "author"); rec.Code != http.StatusNotFound {
				t.Errorf("status %d, want %d", rec.Code, http.StatusNotFound)
			}
		})
	}
}

func TestServeMe(t *testing.T) {
	p, api := newTestPlugin(t, "ilya, 6y4b85csh7g7trjmj4s1sch8hy")
	api.addUser("6y4b85csh7g7trjmj4s1sch8hy", "anton", "system_user", "en")
	api.addUser("ilya", "Ilya", "system_user", "en")
	api.addUser("sasha", "sasha", "system_user team_admin", "en")
	api.addUser("root", "root", "system_admin", "en")

	tests := []struct {
		name   string
		userID string
		want   bool
	}{
		{"listed by ID", "6y4b85csh7g7trjmj4s1sch8hy", true},
		{"listed by username", "ilya", true},
		{"system admin", "root", true},
		{"a team admin is not a moderator", "sasha", false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := request(t, p, http.MethodGet, "/me", tt.userID)
			if rec.Code != http.StatusOK {
				t.Fatalf("status %d, want %d", rec.Code, http.StatusOK)
			}

			if got := jsonBody(t, rec.Body.Bytes())["moderator"]; got != tt.want {
				t.Errorf("moderator = %v, want %v", got, tt.want)
			}
		})
	}

	t.Run("unknown user", func(t *testing.T) {
		if rec := request(t, p, http.MethodGet, "/me", "nobody"); rec.Code != http.StatusForbidden {
			t.Errorf("status %d, want %d", rec.Code, http.StatusForbidden)
		}
	})
}

func TestTheAuthorClosesTheirOwnThread(t *testing.T) {
	root := makePost(model.StringInterface{"attachments": []any{"one"}})
	p, api := newTestPlugin(t, "", root)
	api.addUser("author", "author", "system_user", "en")

	rec := request(t, p, http.MethodPost, "/threads/"+root.Id+"/lock", "author")
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d, want %d: %s", rec.Code, http.StatusOK, rec.Body.String())
	}

	if body := jsonBody(t, rec.Body.Bytes()); body["closed"] != true || body["post_id"] != root.Id {
		t.Errorf("response = %v, want the thread reported closed", body)
	}

	saved := api.posts[root.Id]
	if !isClosed(saved) || propValue(saved, propClosedBy) != "author" {
		t.Errorf("saved props = %v, want the lock record by the author", saved.Props)
	}

	if len(saved.Props["attachments"].([]any)) != 1 {
		t.Errorf("saved props = %v, want the other props kept", saved.Props)
	}

	// Asking again changes nothing: one update in all.
	request(t, p, http.MethodPost, "/threads/"+root.Id+"/lock", "author")
	if len(api.updated) != 1 {
		t.Errorf("%d updates, want 1", len(api.updated))
	}
}

func TestOnlyAModeratorClosesAnotherAuthorsThread(t *testing.T) {
	root := makePost(nil)
	p, api := newTestPlugin(t, "ilya", root)
	api.addUser("author", "author", "system_user", "en")
	api.addUser("sasha", "sasha", "system_user", "en")
	api.addUser("ilya", "ilya", "system_user", "en")

	if rec := request(t, p, http.MethodPost, "/threads/"+root.Id+"/lock", "sasha"); rec.Code != http.StatusForbidden {
		t.Errorf("another member: status %d, want %d", rec.Code, http.StatusForbidden)
	}

	if len(api.updated) != 0 {
		t.Errorf("%d updates, want none", len(api.updated))
	}

	if rec := request(t, p, http.MethodPost, "/threads/"+root.Id+"/lock", "ilya"); rec.Code != http.StatusOK {
		t.Errorf("moderator: status %d, want %d: %s", rec.Code, http.StatusOK, rec.Body.String())
	}

	if got := propValue(api.posts[root.Id], propClosedBy); got != "ilya" {
		t.Errorf("closed by %q, want the moderator", got)
	}
}

func TestLockRejectsWhatIsNotAThreadRoot(t *testing.T) {
	root := makePost(nil)
	reply := &model.Post{Id: model.NewId(), RootId: root.Id, UserId: "author", Props: model.StringInterface{}}
	p, api := newTestPlugin(t, "", root, reply)
	api.addUser("author", "author", "system_user", "en")

	if rec := request(t, p, http.MethodPost, "/threads/"+reply.Id+"/lock", "author"); rec.Code != http.StatusBadRequest {
		t.Errorf("reply: status %d, want %d", rec.Code, http.StatusBadRequest)
	}

	if rec := request(t, p, http.MethodPost, "/threads/"+model.NewId()+"/lock", "author"); rec.Code != http.StatusNotFound {
		t.Errorf("missing post: status %d, want %d", rec.Code, http.StatusNotFound)
	}

	if len(api.updated) != 0 {
		t.Errorf("%d updates, want none", len(api.updated))
	}
}

func TestTheAuthorOpensTheThreadTheyClosed(t *testing.T) {
	root := makeClosedPost("author", int64(1))
	root.Props["attachments"] = []any{"one"}
	p, api := newTestPlugin(t, "", root)
	api.addUser("author", "author", "system_user", "en")

	rec := request(t, p, http.MethodPost, "/threads/"+root.Id+"/unlock", "author")
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d, want %d: %s", rec.Code, http.StatusOK, rec.Body.String())
	}

	if body := jsonBody(t, rec.Body.Bytes()); body["closed"] != false {
		t.Errorf("response = %v, want the thread reported open", body)
	}

	if props := api.posts[root.Id].Props; isClosed(api.posts[root.Id]) || len(props) != 1 {
		t.Errorf("saved props = %v, want only the other props left", props)
	}
}

func TestOnlyAModeratorOpensTheThreadAModeratorClosed(t *testing.T) {
	root := makeClosedPost("moderator", int64(1))
	p, api := newTestPlugin(t, "moderator", root)
	api.addUser("author", "author", "system_user", "en")
	api.addUser("moderator", "moderator", "system_user", "en")

	if rec := request(t, p, http.MethodPost, "/threads/"+root.Id+"/unlock", "author"); rec.Code != http.StatusForbidden {
		t.Errorf("author: status %d, want %d", rec.Code, http.StatusForbidden)
	}

	if len(api.updated) != 0 {
		t.Errorf("%d updates, want none", len(api.updated))
	}

	if rec := request(t, p, http.MethodPost, "/threads/"+root.Id+"/unlock", "moderator"); rec.Code != http.StatusOK {
		t.Errorf("moderator: status %d, want %d: %s", rec.Code, http.StatusOK, rec.Body.String())
	}

	if isClosed(api.posts[root.Id]) {
		t.Errorf("props = %v, want the thread open", api.posts[root.Id].Props)
	}
}

func TestRepliesToTheThreadAreDeclinedOnceItIsClosed(t *testing.T) {
	root := makePost(nil)
	p, api := newTestPlugin(t, "", root)
	api.addUser("author", "author", "system_user", "en")
	api.addUser("other", "other", "system_user", "en")

	reply := &model.Post{UserId: "other", RootId: root.Id}
	if _, reason := p.MessageWillBePosted(nil, reply); reason != "" {
		t.Fatalf("an open thread declined a reply: %q", reason)
	}

	request(t, p, http.MethodPost, "/threads/"+root.Id+"/lock", "author")

	// From now on every client is declined, the author's included.
	for _, userID := range []string{"other", "author"} {
		reply.UserId = userID
		if _, reason := p.MessageWillBePosted(nil, reply); reason != closedReplyMessage("en") {
			t.Errorf("reply by %s: reason %q, want the thread declined", userID, reason)
		}
	}
}
