package main

import (
	"testing"

	"github.com/mattermost/mattermost/server/public/model"
)

func makePost(props model.StringInterface) *model.Post {
	return &model.Post{
		Id:        model.NewId(),
		UserId:    "author",
		ChannelId: channelID,
		Props:     props,
	}
}

func makeClosedPost(by string, at any) *model.Post {
	return makePost(model.StringInterface{
		propClosed:   closedValue,
		propClosedBy: by,
		propClosedAt: at,
	})
}

func TestMayChange(t *testing.T) {
	tests := []struct {
		name     string
		post     *model.Post
		userID   string
		moder    bool
		closing  bool
		expected bool
	}{
		{"the author closes their open thread", makePost(nil), "author", false, true, true},
		{"a moderator closes an open thread", makePost(nil), "moderator", true, true, true},
		{"another member cannot close an open thread", makePost(nil), "other", false, true, false},
		{"closing a closed thread changes nothing, author", makeClosedPost("author", int64(1)), "author", false, true, true},
		{"closing a closed thread changes nothing, moderator", makeClosedPost("author", int64(1)), "moderator", true, true, true},
		{"another member cannot close a closed thread", makeClosedPost("author", int64(1)), "other", false, true, false},
		{"the author opens the thread they closed", makeClosedPost("author", int64(1)), "author", false, false, true},
		{"the author cannot open a moderator's closure", makeClosedPost("moderator", int64(1)), "author", false, false, false},
		{"a moderator opens someone else's closure", makeClosedPost("author", int64(1)), "moderator", true, false, true},
		{"another member cannot open a closed thread", makeClosedPost("moderator", int64(1)), "other", false, false, false},
		{"opening an open thread changes nothing, author", makePost(nil), "author", false, false, true},
		{"opening an open thread changes nothing, moderator", makePost(nil), "moderator", true, false, true},
		{"another member cannot open an open thread", makePost(nil), "other", false, false, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := mayChange(tt.post, tt.userID, tt.moder, tt.closing); got != tt.expected {
				t.Errorf("mayChange() = %v, want %v", got, tt.expected)
			}
		})
	}
}

func TestIsClosed(t *testing.T) {
	tests := []struct {
		name  string
		props model.StringInterface
		want  bool
	}{
		{"closed", model.StringInterface{propClosed: "true"}, true},
		{"open", model.StringInterface{}, false},
		{"explicitly not closed", model.StringInterface{propClosed: "false"}, false},
		{"other value", model.StringInterface{propClosed: true}, false},
		{"nil props", nil, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := isClosed(makePost(tt.props)); got != tt.want {
				t.Errorf("isClosed() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestClosable(t *testing.T) {
	tests := []struct {
		name string
		post *model.Post
		want bool
	}{
		{"root post", makePost(nil), true},
		{"reply", &model.Post{RootId: model.NewId(), Props: model.StringInterface{}}, false},
		{"deleted", &model.Post{DeleteAt: 1, Props: model.StringInterface{}}, false},
		{"system message", &model.Post{Type: "system_add_to_channel", Props: model.StringInterface{}}, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := closable(tt.post); got != tt.want {
				t.Errorf("closable() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestSameLock(t *testing.T) {
	old := makeClosedPost("moderator", int64(1700000000000))

	tests := []struct {
		name string
		next *model.Post
		want bool
	}{
		// The server decodes numbers as float64: the same record must still
		// count as unchanged once it has been there and back.
		{"same record after a round trip", makeClosedPost("moderator", float64(1700000000000)), true},
		{"lock removed", makePost(model.StringInterface{}), false},
		{"closed by someone else", makeClosedPost("author", float64(1700000000000)), false},
		{"closed at another time", makeClosedPost("moderator", float64(1700000000001)), false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := sameLock(tt.next, old); got != tt.want {
				t.Errorf("sameLock() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestClosedPost(t *testing.T) {
	root := makePost(model.StringInterface{"attachments": []any{"one"}, "from_webhook": "true"})

	post := closedPost(root, "moderator", 1700000000000)

	if !isClosed(post) || propValue(post, propClosedBy) != "moderator" || propValue(post, propClosedAt) != "1700000000000" {
		t.Errorf("closedPost() did not set the lock record: %v", post.Props)
	}

	if len(post.Props["attachments"].([]any)) != 1 || post.Props["from_webhook"] != "true" {
		t.Errorf("closedPost() lost the other props: %v", post.Props)
	}

	if _, changed := root.Props[propClosed]; changed {
		t.Errorf("closedPost() changed the post from the store: %v", root.Props)
	}
}

func TestOpenedPost(t *testing.T) {
	root := makeClosedPost("moderator", int64(1700000000000))
	root.Props["attachments"] = []any{"one"}

	post := openedPost(root)

	if len(post.Props) != 1 {
		t.Errorf("openedPost() should leave only the other props: %v", post.Props)
	}

	if _, still := root.Props[propClosed]; !still {
		t.Errorf("openedPost() changed the post from the store: %v", root.Props)
	}
}

func TestCanClose(t *testing.T) {
	tests := []struct {
		name      string
		post      *model.Post
		userID    string
		moderator bool
		want      bool
	}{
		{"author", makePost(nil), "author", false, true},
		{"someone else", makePost(nil), "other", false, false},
		{"moderator on another author's post", makePost(nil), "other", true, true},
		{"already closed", makeClosedPost("author", int64(1)), "author", false, true},
		{"reply", &model.Post{RootId: model.NewId(), UserId: "author", Props: model.StringInterface{}}, "author", true, false},
		{"deleted", &model.Post{DeleteAt: 1, UserId: "author", Props: model.StringInterface{}}, "author", true, false},
		{"system message", &model.Post{Type: "system_add_to_channel", UserId: "author", Props: model.StringInterface{}}, "author", true, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := canClose(tt.post, tt.userID, tt.moderator); got != tt.want {
				t.Errorf("canClose() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestCanOpen(t *testing.T) {
	tests := []struct {
		name      string
		post      *model.Post
		userID    string
		moderator bool
		want      bool
	}{
		{"author who closed it", makeClosedPost("author", int64(1)), "author", false, true},
		{"author when a moderator closed it", makeClosedPost("moderator", int64(1)), "author", false, false},
		{"moderator", makeClosedPost("author", int64(1)), "moderator", true, true},
		{"someone else", makeClosedPost("author", int64(1)), "other", false, false},
		{"open thread", makePost(nil), "author", false, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := canOpen(tt.post, tt.userID, tt.moderator); got != tt.want {
				t.Errorf("canOpen() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestParseModerators(t *testing.T) {
	set := parseModerators("Ilya, sasha\nx0y1z2a3b4c5d6e7f8g9h0i1j\r\n;two words\t")

	want := map[string]struct{}{"ilya": {}, "sasha": {}, "x0y1z2a3b4c5d6e7f8g9h0i1j": {}, "two": {}, "words": {}}
	if len(set) != len(want) {
		t.Fatalf("parseModerators() = %v, want %v", set, want)
	}

	for entry := range want {
		if _, ok := set[entry]; !ok {
			t.Errorf("parseModerators() is missing %q: %v", entry, set)
		}
	}
}

func TestIsModerator(t *testing.T) {
	configuration := &configuration{Moderators: "ilya, 6y4b85csh7g7trjmj4s1sch8hy"}
	configuration.compile()

	tests := []struct {
		name string
		user *model.User
		want bool
	}{
		{"system admin", &model.User{Id: "admin", Username: "root", Roles: "system_admin"}, true},
		{"listed by ID", &model.User{Id: "6y4b85csh7g7trjmj4s1sch8hy", Username: "anton", Roles: "system_user"}, true},
		{"listed by username, whatever the case", &model.User{Id: "someone", Username: "Ilya", Roles: "system_user"}, true},
		{"not listed", &model.User{Id: "other", Username: "sasha", Roles: "system_user"}, false},
		{"not even a team admin", &model.User{Id: "other", Username: "sasha", Roles: "system_user team_admin"}, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := isModerator(tt.user, configuration); got != tt.want {
				t.Errorf("isModerator() = %v, want %v", got, tt.want)
			}
		})
	}

	t.Run("no configuration yet", func(t *testing.T) {
		if isModerator(&model.User{Id: "other", Username: "sasha", Roles: "system_user"}, nil) {
			t.Error("isModerator() = true without a configuration")
		}
	})
}

func TestMessages(t *testing.T) {
	tests := []struct {
		locale string
		want   string
	}{
		{"ru", "Обсуждение в этом треде закрыто: новые ответы не принимаются."},
		{"ru-RU", "Обсуждение в этом треде закрыто: новые ответы не принимаются."},
		{"en", "This thread is closed: new replies are not accepted."},
		{"", "This thread is closed: new replies are not accepted."},
		{"de", "This thread is closed: new replies are not accepted."},
	}

	for _, tt := range tests {
		t.Run("locale "+tt.locale, func(t *testing.T) {
			if got := closedReplyMessage(tt.locale); got != tt.want {
				t.Errorf("closedReplyMessage() = %q, want %q", got, tt.want)
			}
		})
	}

	if lockedEditMessage("en") == lockedEditMessage("ru") {
		t.Error("lockedEditMessage() should follow the locale too")
	}
}
