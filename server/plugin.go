// Close Thread: lets the author of a post or a moderator close the
// discussion in its thread. The lock is a record in the root post's props, so
// it travels with the post to every client, and the server itself declines
// new replies to a closed thread whichever client they come from.
package main

import (
	"sync"
	"sync/atomic"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

// Plugin is the server side.
type Plugin struct {
	plugin.MattermostPlugin

	configuration atomic.Pointer[configuration]

	// opening marks the threads this plugin is opening right now, so that
	// MessageWillBeUpdated lets its own update through.
	opening sync.Map
}

// OnConfigurationChange runs once before OnActivate and again whenever the
// settings change in the System Console.
func (p *Plugin) OnConfigurationChange() error {
	var configuration configuration
	if err := p.API.LoadPluginConfiguration(&configuration); err != nil {
		return err
	}

	configuration.compile()
	p.configuration.Store(&configuration)
	return nil
}

func (p *Plugin) OnActivate() error {
	if p.configuration.Load() == nil {
		return p.OnConfigurationChange()
	}

	return nil
}

// MessageWillBePosted declines a reply to a closed thread, whoever sends it
// and whatever client it comes from. A post the plugin has no objection to is
// handed back untouched.
func (p *Plugin) MessageWillBePosted(_ *plugin.Context, post *model.Post) (*model.Post, string) {
	if post.RootId == "" {
		return post, ""
	}

	root, appErr := p.API.GetPost(post.RootId)
	if appErr != nil {
		// A reply to a missing root is the server's own error to report.
		return post, ""
	}

	if !isClosed(root) {
		return post, ""
	}

	return nil, closedReplyMessage(p.localeOf(post.UserId))
}

// MessageWillBeUpdated keeps a closed thread closed: an edit of the root post
// may not remove or change the lock record. Only the plugin's own unlock does
// that, after checking who is asking (see serveSetClosed).
//
// The edited post is handed back when the plugin has no objection: the server
// takes a missing post for a rejection even when the reason is empty (and so
// refused every edit on the server while this returned nil).
func (p *Plugin) MessageWillBeUpdated(_ *plugin.Context, newPost, oldPost *model.Post) (*model.Post, string) {
	if !isClosed(oldPost) {
		return newPost, ""
	}

	if _, opening := p.opening.Load(oldPost.Id); opening {
		return newPost, ""
	}

	if sameLock(newPost, oldPost) {
		return newPost, ""
	}

	return nil, lockedEditMessage(p.localeOf(newPost.UserId))
}

// isModerator reports whether the user may close and open any thread: system
// admins always, and the accounts listed in the plugin settings.
func (p *Plugin) isModerator(user *model.User) bool {
	return isModerator(user, p.configuration.Load())
}

// localeOf is the user's language for messages the plugin hands back to them.
func (p *Plugin) localeOf(userID string) string {
	user, appErr := p.API.GetUser(userID)
	if appErr != nil || user.Locale == "" {
		return "en"
	}

	return user.Locale
}
