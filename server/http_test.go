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

func lockPath(rootID string) string {
	return "/threads/" + rootID + "/lock"
}

func unlockPath(rootID string) string {
	return "/threads/" + rootID + "/unlock"
}

func TestServeHTTPRequiresALoggedInUser(t *testing.T) {
	p, _ := newTestPlugin(t, "")

	for _, path := range []string{"/me", lockPath(model.NewId())} {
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
		{"a lock that is not a POST", http.MethodGet, lockPath(root.Id)},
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
	api.addUser("author", "author", "system_user", "en", channelID)

	rec := request(t, p, http.MethodPost, lockPath(root.Id), "author")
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
	request(t, p, http.MethodPost, lockPath(root.Id), "author")
	if len(api.updated) != 1 {
		t.Errorf("%d updates, want 1", len(api.updated))
	}
}

func TestOnlyAModeratorClosesAnotherAuthorsThread(t *testing.T) {
	root := makePost(nil)
	p, api := newTestPlugin(t, "ilya", root)
	api.addUser("author", "author", "system_user", "en", channelID)
	api.addUser("sasha", "sasha", "system_user", "en", channelID)
	api.addUser("ilya", "ilya", "system_user", "en", channelID)

	if rec := request(t, p, http.MethodPost, lockPath(root.Id), "sasha"); rec.Code != http.StatusForbidden {
		t.Errorf("another member: status %d, want %d", rec.Code, http.StatusForbidden)
	}

	if len(api.updated) != 0 {
		t.Errorf("%d updates, want none", len(api.updated))
	}

	if rec := request(t, p, http.MethodPost, lockPath(root.Id), "ilya"); rec.Code != http.StatusOK {
		t.Errorf("moderator: status %d, want %d: %s", rec.Code, http.StatusOK, rec.Body.String())
	}

	if got := propValue(api.posts[root.Id], propClosedBy); got != "ilya" {
		t.Errorf("closed by %q, want the moderator", got)
	}
}

func TestLockRejectsWhatIsNotAThreadRoot(t *testing.T) {
	root := makePost(nil)
	reply := &model.Post{Id: model.NewId(), RootId: root.Id, UserId: "author", ChannelId: channelID}
	p, api := newTestPlugin(t, "", root, reply)
	api.addUser("author", "author", "system_user", "en", channelID)

	if rec := request(t, p, http.MethodPost, lockPath(reply.Id), "author"); rec.Code != http.StatusBadRequest {
		t.Errorf("reply: status %d, want %d", rec.Code, http.StatusBadRequest)
	}

	if rec := request(t, p, http.MethodPost, lockPath(model.NewId()), "author"); rec.Code != http.StatusNotFound {
		t.Errorf("missing post: status %d, want %d", rec.Code, http.StatusNotFound)
	}

	if len(api.updated) != 0 {
		t.Errorf("%d updates, want none", len(api.updated))
	}
}

func TestAThreadIsNotFoundWithoutTheRightToReadTheChannel(t *testing.T) {
	root := makePost(nil)
	reply := &model.Post{Id: model.NewId(), RootId: root.Id, UserId: "author", ChannelId: channelID}
	p, api := newTestPlugin(t, "moderator", root, reply)
	api.addUser("author", "author", "system_user", "en")          // not in the channel
	api.addUser("moderator", "moderator", "system_user", "en")    // nor in it
	api.addUser("sasha", "sasha", "system_user", "en", channelID) // in it, nobody to the thread

	// The answer to a post that does not exist, to compare with.
	missing := request(t, p, http.MethodPost, lockPath(model.NewId()), "sasha")

	tests := []struct {
		name   string
		userID string
		path   string
	}{
		{"the author, not in the channel", "author", lockPath(root.Id)},
		{"the author, on a thread they closed", "author", unlockPath(root.Id)},
		{"a moderator who is not in the channel", "moderator", lockPath(root.Id)},
		{"a reply in that channel, not even that it is one", "moderator", lockPath(reply.Id)},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := request(t, p, http.MethodPost, tt.path, tt.userID)
			if rec.Code != missing.Code || rec.Body.String() != missing.Body.String() {
				t.Errorf("got %d %q, want the answer to an unknown post: %d %q",
					rec.Code, rec.Body.String(), missing.Code, missing.Body.String())
			}
		})
	}

	if len(api.updated) != 0 {
		t.Errorf("%d updates, want none", len(api.updated))
	}

	// A member of the channel who is neither the author nor a moderator is
	// refused as before.
	if rec := request(t, p, http.MethodPost, lockPath(root.Id), "sasha"); rec.Code != http.StatusForbidden {
		t.Errorf("a member: status %d, want %d", rec.Code, http.StatusForbidden)
	}

	// A system admin reads every channel, the ones they are not in too.
	api.addUser("admin", "admin", "system_admin", "en")
	if rec := request(t, p, http.MethodPost, lockPath(root.Id), "admin"); rec.Code != http.StatusOK {
		t.Errorf("a system admin: status %d, want %d: %s", rec.Code, http.StatusOK, rec.Body.String())
	}
}

func TestTheAuthorRemovedFromTheChannelLosesTheThread(t *testing.T) {
	root := makePost(nil)
	p, api := newTestPlugin(t, "", root)
	api.addUser("author", "author", "system_user", "en", channelID)

	if rec := request(t, p, http.MethodPost, lockPath(root.Id), "author"); rec.Code != http.StatusOK {
		t.Fatalf("while in the channel: status %d, want %d: %s", rec.Code, http.StatusOK, rec.Body.String())
	}

	api.removeMember("author", channelID)

	for _, path := range []string{unlockPath(root.Id), lockPath(root.Id)} {
		if rec := request(t, p, http.MethodPost, path, "author"); rec.Code != http.StatusNotFound {
			t.Errorf("removed from the channel, POST %s: status %d, want %d", path, rec.Code, http.StatusNotFound)
		}
	}

	if got := propValue(api.posts[root.Id], propClosedBy); got != "author" || len(api.updated) != 1 {
		t.Errorf("%d updates, the thread closed by %q: want the one closing update and the thread as it was", len(api.updated), got)
	}
}

func TestTheAuthorOpensTheThreadTheyClosed(t *testing.T) {
	root := makeClosedPost("author", int64(1))
	root.Props["attachments"] = []any{"one"}
	p, api := newTestPlugin(t, "", root)
	api.addUser("author", "author", "system_user", "en", channelID)

	rec := request(t, p, http.MethodPost, unlockPath(root.Id), "author")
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
	api.addUser("author", "author", "system_user", "en", channelID)
	api.addUser("moderator", "moderator", "system_user", "en", channelID)

	if rec := request(t, p, http.MethodPost, unlockPath(root.Id), "author"); rec.Code != http.StatusForbidden {
		t.Errorf("author: status %d, want %d", rec.Code, http.StatusForbidden)
	}

	if len(api.updated) != 0 {
		t.Errorf("%d updates, want none", len(api.updated))
	}

	if rec := request(t, p, http.MethodPost, unlockPath(root.Id), "moderator"); rec.Code != http.StatusOK {
		t.Errorf("moderator: status %d, want %d: %s", rec.Code, http.StatusOK, rec.Body.String())
	}

	if isClosed(api.posts[root.Id]) {
		t.Errorf("props = %v, want the thread open", api.posts[root.Id].Props)
	}
}

func TestAskingForTheStateTheThreadIsInChangesNothing(t *testing.T) {
	t.Run("opening a thread that is open", func(t *testing.T) {
		root := makePost(nil)
		p, api := newTestPlugin(t, "moderator", root)
		api.addUser("author", "author", "system_user", "en", channelID)
		api.addUser("moderator", "moderator", "system_user", "en", channelID)
		api.addUser("sasha", "sasha", "system_user", "en", channelID)

		for _, userID := range []string{"author", "moderator"} {
			rec := request(t, p, http.MethodPost, unlockPath(root.Id), userID)
			body := jsonBody(t, rec.Body.Bytes())
			if rec.Code != http.StatusOK || body["closed"] != false || body["post_id"] != root.Id {
				t.Errorf("%s: status %d, body %v; want %d and the thread reported open", userID, rec.Code, body, http.StatusOK)
			}
		}

		if len(api.updated) != 0 {
			t.Errorf("%d updates, want none", len(api.updated))
		}

		// Anyone else is refused, the thread open or closed.
		if rec := request(t, p, http.MethodPost, unlockPath(root.Id), "sasha"); rec.Code != http.StatusForbidden {
			t.Errorf("another member: status %d, want %d", rec.Code, http.StatusForbidden)
		}
	})

	t.Run("closing a thread that is closed", func(t *testing.T) {
		root := makeClosedPost("moderator", int64(7))
		p, api := newTestPlugin(t, "", root)
		api.addUser("author", "author", "system_user", "en", channelID)
		api.addUser("sasha", "sasha", "system_user", "en", channelID)

		rec := request(t, p, http.MethodPost, lockPath(root.Id), "author")
		if body := jsonBody(t, rec.Body.Bytes()); rec.Code != http.StatusOK || body["closed"] != true {
			t.Errorf("the author: status %d, body %v; want %d and the thread reported closed", rec.Code, body, http.StatusOK)
		}

		// The record still names who closed it.
		if got := propValue(api.posts[root.Id], propClosedBy); got != "moderator" || len(api.updated) != 0 {
			t.Errorf("%d updates, closed by %q: want none and the record as it was", len(api.updated), got)
		}

		if rec := request(t, p, http.MethodPost, lockPath(root.Id), "sasha"); rec.Code != http.StatusForbidden {
			t.Errorf("another member: status %d, want %d", rec.Code, http.StatusForbidden)
		}
	})
}

func TestRepliesToTheThreadAreDeclinedOnceItIsClosed(t *testing.T) {
	root := makePost(nil)
	p, api := newTestPlugin(t, "", root)
	api.addUser("author", "author", "system_user", "en", channelID)
	api.addUser("other", "other", "system_user", "en")

	reply := &model.Post{UserId: "other", RootId: root.Id}
	if _, reason := p.MessageWillBePosted(nil, reply); reason != "" {
		t.Fatalf("an open thread declined a reply: %q", reason)
	}

	request(t, p, http.MethodPost, lockPath(root.Id), "author")

	// From now on every client is declined, the author's included.
	for _, userID := range []string{"other", "author"} {
		reply.UserId = userID
		if _, reason := p.MessageWillBePosted(nil, reply); reason != closedReplyMessage("en") {
			t.Errorf("reply by %s: reason %q, want the thread declined", userID, reason)
		}
	}
}
