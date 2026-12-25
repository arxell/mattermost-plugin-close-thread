package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

// channelID is the channel the posts of the tests are in.
const channelID = "channel"

// fakeAPI answers the calls the plugin makes and records the updates. It
// behaves like the server where it matters here: posts handed out have made a
// round trip through JSON, every update goes through the plugin's own
// MessageWillBeUpdated hook, and the right to read a channel is granted as the
// server grants it. Every other method of the plugin API is left nil, so an
// unexpected dependency shows up as a panic in the tests.
type fakeAPI struct {
	plugin.API

	settings map[string]any
	posts    map[string]*model.Post
	users    map[string]*model.User
	updated  []*model.Post
	// members, by channel ID: the users who can read it.
	members map[string]map[string]bool

	plugin *Plugin
}

func newFakeAPI(moderators string) *fakeAPI {
	return &fakeAPI{
		settings: map[string]any{"moderators": moderators},
		posts:    map[string]*model.Post{},
		users:    map[string]*model.User{},
		members:  map[string]map[string]bool{},
	}
}

// addUser gives the user the channels they can read.
func (a *fakeAPI) addUser(id, username, roles, locale string, channels ...string) {
	a.users[id] = &model.User{Id: id, Username: username, Roles: roles, Locale: locale}
	for _, channelID := range channels {
		a.addMember(id, channelID)
	}
}

func (a *fakeAPI) addMember(userID, channelID string) {
	if a.members[channelID] == nil {
		a.members[channelID] = map[string]bool{}
	}

	a.members[channelID][userID] = true
}

func (a *fakeAPI) removeMember(userID, channelID string) {
	delete(a.members[channelID], userID)
}

func (a *fakeAPI) HasPermissionToChannel(userID, channelID string, permission *model.Permission) bool {
	if permission != model.PermissionReadChannel {
		// The plugin asks the server for nothing else of a channel.
		panic("HasPermissionToChannel: unexpected permission " + permission.Id)
	}

	// The server: a member of the channel has the right, a system admin has
	// it in every channel, and nobody else does.
	if user := a.users[userID]; user != nil && strings.Contains(user.Roles, "system_admin") {
		return true
	}

	return a.members[channelID][userID]
}

func (a *fakeAPI) LoadPluginConfiguration(dest any) error {
	data, err := json.Marshal(a.settings)
	if err != nil {
		return err
	}

	return json.Unmarshal(data, dest)
}

func (a *fakeAPI) GetPost(postID string) (*model.Post, *model.AppError) {
	post, ok := a.posts[postID]
	if !ok {
		return nil, model.NewAppError("GetPost", "api.post.get.app_error", nil, "", http.StatusNotFound)
	}

	return throughJSON(post), nil
}

func (a *fakeAPI) GetUser(userID string) (*model.User, *model.AppError) {
	user, ok := a.users[userID]
	if !ok {
		return nil, model.NewAppError("GetUser", "api.user.get.app_error", nil, "", http.StatusNotFound)
	}

	return user, nil
}

func (a *fakeAPI) UpdatePost(post *model.Post) (*model.Post, *model.AppError) {
	a.updated = append(a.updated, post)

	// As the server reads the hook: no post back means rejection, whatever
	// the reason says.
	next, reason := a.plugin.MessageWillBeUpdated(nil, post, a.posts[post.Id])
	if next == nil {
		return nil, model.NewAppError("UpdatePost", "Post rejected by plugin. "+reason, nil, "", http.StatusBadRequest)
	}

	a.posts[post.Id] = throughJSON(next)
	return throughJSON(next), nil
}

func (a *fakeAPI) LogError(_ string, _ ...any) {}

// throughJSON gives the post the shape it has after the server has sent it.
func throughJSON(post *model.Post) *model.Post {
	var copy model.Post

	data, err := json.Marshal(post)
	if err != nil {
		panic(err)
	}

	if err = json.Unmarshal(data, &copy); err != nil {
		panic(err)
	}

	return &copy
}

func newTestPlugin(t *testing.T, moderators string, posts ...*model.Post) (*Plugin, *fakeAPI) {
	t.Helper()

	api := newFakeAPI(moderators)
	for _, post := range posts {
		api.posts[post.Id] = throughJSON(post)
	}

	p := &Plugin{}
	p.API = api
	api.plugin = p

	if err := p.OnConfigurationChange(); err != nil {
		t.Fatalf("OnConfigurationChange() failed: %v", err)
	}

	return p, api
}

func TestOnActivateLoadsTheConfiguration(t *testing.T) {
	p, _ := newTestPlugin(t, "ilya")

	// A freshly started plugin is configured before it is activated.
	p.configuration.Store(nil)
	if err := p.OnActivate(); err != nil {
		t.Fatalf("OnActivate() failed: %v", err)
	}

	if p.isModerator(&model.User{Id: "x", Username: "ilya", Roles: "system_user"}) != true {
		t.Error("OnActivate() left the plugin without its settings")
	}
}

func TestMessageWillBePosted(t *testing.T) {
	openRoot := makePost(nil)
	closedRoot := makeClosedPost("author", int64(1))
	p, _ := newTestPlugin(t, "", openRoot, closedRoot)

	tests := []struct {
		name string
		post *model.Post
		want string
	}{
		{"new post in a channel", &model.Post{UserId: "other"}, ""},
		{"reply to an open thread", &model.Post{UserId: "other", RootId: openRoot.Id}, ""},
		{"reply to a closed thread", &model.Post{UserId: "other", RootId: closedRoot.Id}, closedReplyMessage("en")},
		{"the author answering their own closed thread", &model.Post{UserId: "author", RootId: closedRoot.Id}, closedReplyMessage("en")},
		{"reply to a missing root is left to the server", &model.Post{UserId: "other", RootId: model.NewId()}, ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			post, reason := p.MessageWillBePosted(nil, tt.post)
			if tt.want == "" && post != tt.post {
				t.Errorf("MessageWillBePosted() returned %p, want the post it was given", post)
			}

			if reason != tt.want {
				t.Errorf("MessageWillBePosted() reason = %q, want %q", reason, tt.want)
			}
		})
	}
}

func TestMessageWillBePostedSpeaksTheSendersLanguage(t *testing.T) {
	closedRoot := makeClosedPost("author", int64(1))
	p, api := newTestPlugin(t, "", closedRoot)
	api.addUser("ilya", "ilya", "system_user", "ru")

	_, reason := p.MessageWillBePosted(nil, &model.Post{UserId: "ilya", RootId: closedRoot.Id})
	if want := closedReplyMessage("ru"); reason != want {
		t.Errorf("reason = %q, want %q", reason, want)
	}
}

func TestMessageWillBeUpdated(t *testing.T) {
	closedRoot := makeClosedPost("moderator", int64(1))
	p, _ := newTestPlugin(t, "", closedRoot)

	tests := []struct {
		name string
		next *model.Post
		want string
	}{
		{"an edit that keeps the lock", closedPost(closedRoot, "moderator", int64(1)), ""},
		{"an edit that removes the lock", makePost(model.StringInterface{}), lockedEditMessage("en")},
		{"an edit that changes who closed it", closedPost(closedRoot, "author", int64(1)), lockedEditMessage("en")},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			post, reason := p.MessageWillBeUpdated(nil, tt.next, closedRoot)
			if tt.want == "" && post != tt.next {
				t.Errorf("MessageWillBeUpdated() returned %p, want the post it was given", post)
			}

			if reason != tt.want {
				t.Errorf("MessageWillBeUpdated() reason = %q, want %q", reason, tt.want)
			}
		})
	}
}

func TestMessageWillBeUpdatedIgnoresOpenThreads(t *testing.T) {
	openRoot := makePost(nil)
	p, _ := newTestPlugin(t, "", openRoot)

	edited := openRoot.Clone()
	edited.Message = "edited"
	if post, reason := p.MessageWillBeUpdated(nil, edited, openRoot); post != edited || reason != "" {
		t.Errorf("MessageWillBeUpdated() = %p, %q for an open thread, want the edited post back and no reason", post, reason)
	}

	// Through the plugin API as well, the way the server runs it: an edit
	// that has nothing to do with a closed thread must not be refused.
	if _, appErr := p.API.UpdatePost(edited); appErr != nil {
		t.Errorf("UpdatePost() refused an edit of an open thread: %v", appErr.Message)
	}
}

func TestOnlyThePluginsOwnUnlockRemovesTheLock(t *testing.T) {
	closedRoot := makeClosedPost("moderator", int64(1))
	p, _ := newTestPlugin(t, "", closedRoot)

	if _, appErr := p.API.UpdatePost(openedPost(closedRoot)); appErr == nil {
		t.Fatal("UpdatePost() removed the lock of a plain update, want it refused")
	}

	p.opening.Store(closedRoot.Id, struct{}{})
	if _, appErr := p.API.UpdatePost(openedPost(closedRoot)); appErr != nil {
		t.Fatalf("UpdatePost() refused the plugin's own unlock: %v", appErr.Message)
	}
}

func TestConfigurationChangeTakesEffectAtOnce(t *testing.T) {
	root := makePost(nil)
	p, api := newTestPlugin(t, "", root)
	api.addUser("ilya", "ilya", "system_user", "en", channelID)

	if rec := request(t, p, http.MethodPost, "/threads/"+root.Id+"/lock", "ilya"); rec.Code != http.StatusForbidden {
		t.Fatalf("before the change: status %d, want %d", rec.Code, http.StatusForbidden)
	}

	api.settings["moderators"] = "ilya"
	if err := p.OnConfigurationChange(); err != nil {
		t.Fatalf("OnConfigurationChange() failed: %v", err)
	}

	if rec := request(t, p, http.MethodPost, "/threads/"+root.Id+"/lock", "ilya"); rec.Code != http.StatusOK {
		t.Fatalf("after the change: status %d, want %d", rec.Code, http.StatusOK)
	}
}

// jsonBody decodes a response body for assertions.
func jsonBody(t *testing.T, data []byte) map[string]any {
	t.Helper()

	var body map[string]any
	if err := json.NewDecoder(bytes.NewReader(data)).Decode(&body); err != nil {
		t.Fatalf("response is not JSON: %v (%q)", err, data)
	}

	return body
}
