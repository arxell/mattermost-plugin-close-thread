package main

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

// userIDHeader carries the logged-in user on every plugin request.
const userIDHeader = "Mattermost-User-Id"

// threadState is what the thread routes return: the thread as it is now.
type threadState struct {
	PostID string `json:"post_id"`
	Closed bool   `json:"closed"`
}

// meResponse tells the webapp whether the user is a moderator, so that it
// offers "Close thread" on other authors' posts too.
type meResponse struct {
	Moderator bool `json:"moderator"`
}

// ServeHTTP handles the plugin's routes. The server mounts them for the web
// app at /plugins/close-thread (older servers: /api/v4/plugins/close-thread)
// and hands the path over without that prefix:
//
//	GET  /me                       is the user a moderator
//	POST /threads/{root_id}/lock   close the thread
//	POST /threads/{root_id}/unlock open the thread
//
// A request is anonymous unless the header carries the user: the server sets
// it for a session in good standing and strips it from every other request,
// so it cannot be forged.
//
// The lock is saved by the plugin rather than through the ordinary post edit,
// so a moderator needs no right to edit someone else's post. What they do
// need is the right to read the channel: the plugin API is trusted and checks
// nothing, so the plugin asks the server itself (see serveSetClosed).
func (p *Plugin) ServeHTTP(_ *plugin.Context, w http.ResponseWriter, r *http.Request) {
	userID := r.Header.Get(userIDHeader)
	if userID == "" {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	if r.Method == http.MethodGet && r.URL.Path == "/me" {
		p.serveMe(w, userID)
		return
	}

	if r.Method == http.MethodPost {
		if rootID, closeThread := parseThreadPath(r.URL.Path); rootID != "" {
			p.serveSetClosed(w, userID, rootID, closeThread)
			return
		}
	}

	http.NotFound(w, r)
}

func (p *Plugin) serveMe(w http.ResponseWriter, userID string) {
	user, appErr := p.API.GetUser(userID)
	if appErr != nil {
		http.Error(w, "unknown user", http.StatusForbidden)
		return
	}

	writeJSON(w, meResponse{Moderator: p.isModerator(user)})
}

func (p *Plugin) serveSetClosed(w http.ResponseWriter, userID, rootID string, closeThread bool) {
	root, appErr := p.API.GetPost(rootID)
	if appErr != nil {
		http.Error(w, "post not found", http.StatusNotFound)
		return
	}

	// A thread in a channel the user cannot read does not exist for them: the
	// author removed from the channel, a moderator who is not in it. Nothing
	// else is said of the post then, not even whether it is a root post.
	if !p.API.HasPermissionToChannel(userID, root.ChannelId, model.PermissionReadChannel) {
		http.Error(w, "post not found", http.StatusNotFound)
		return
	}

	if !closable(root) {
		http.Error(w, "not the root post of a thread", http.StatusBadRequest)
		return
	}

	user, appErr := p.API.GetUser(userID)
	if appErr != nil {
		http.Error(w, "unknown user", http.StatusForbidden)
		return
	}

	if !mayChange(root, userID, p.isModerator(user), closeThread) {
		http.Error(w, "only the author or a moderator can do that", http.StatusForbidden)
		return
	}

	if isClosed(root) != closeThread {
		if appErr = p.save(root, userID, closeThread); appErr != nil {
			p.API.LogError("failed to save the thread state",
				"root_id", rootID, "user_id", userID, "error", appErr.Message)
			http.Error(w, "could not update the thread", http.StatusInternalServerError)
			return
		}
	}

	writeJSON(w, threadState{PostID: rootID, Closed: closeThread})
}

// save writes the new state through UpdatePost, which runs MessageWillBeUpdated
// like any other update: the opening mark tells that hook the change is ours.
func (p *Plugin) save(root *model.Post, userID string, closeThread bool) *model.AppError {
	if closeThread {
		_, appErr := p.API.UpdatePost(closedPost(root, userID, model.GetMillis()))
		return appErr
	}

	p.opening.Store(root.Id, struct{}{})
	defer p.opening.Delete(root.Id)

	_, appErr := p.API.UpdatePost(openedPost(root))
	return appErr
}

// parseThreadPath reads /threads/{root_id}/lock or /unlock; an empty ID means
// the path is not one of them.
func parseThreadPath(path string) (rootID string, closeThread bool) {
	const prefix = "/threads/"

	if !strings.HasPrefix(path, prefix) {
		return "", false
	}

	rootID, action, found := strings.Cut(strings.TrimPrefix(path, prefix), "/")
	if !found || !model.IsValidId(rootID) {
		return "", false
	}

	switch action {
	case "lock":
		return rootID, true
	case "unlock":
		return rootID, false
	}

	return "", false
}

func writeJSON(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(value)
}
