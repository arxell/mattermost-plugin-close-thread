package main

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/mattermost/mattermost/server/public/model"
)

// Props of the root post that keep the lock. They travel with the post, so
// every client learns that the thread is closed from the post itself.
const (
	propClosed   = "thread_locked"
	propClosedBy = "thread_locked_by" // ID of who closed the thread
	propClosedAt = "thread_locked_at" // milliseconds
)

const closedValue = "true"

// isClosed reports whether the post is the root of a closed thread. Only the
// value this plugin writes counts.
func isClosed(post *model.Post) bool {
	value, isString := post.GetProp(propClosed).(string)
	return isString && value == closedValue
}

// closable reports whether a thread can be closed under this post: it must be
// the root post of the thread, not deleted and not a system message.
func closable(post *model.Post) bool {
	return post.RootId == "" && post.DeleteAt == 0 && !post.IsSystemMessage()
}

// canClose: the author of the post or a moderator.
func canClose(post *model.Post, userID string, moderator bool) bool {
	return closable(post) && (post.UserId == userID || moderator)
}

// canOpen: a moderator, or the author when they closed the thread themselves.
// A closure made by a moderator is theirs to lift.
func canOpen(post *model.Post, userID string, moderator bool) bool {
	if !closable(post) || !isClosed(post) {
		return false
	}

	if moderator {
		return true
	}

	return post.UserId == userID && propValue(post, propClosedBy) == userID
}

// mayChange reports whether the user may ask to close or to open the thread.
// Closing follows canClose and opening follows canOpen — and the state the
// thread is in already is the author's and a moderator's to ask for, whoever
// closed the thread: nothing comes of it, so nobody is refused it.
func mayChange(post *model.Post, userID string, moderator, closeThread bool) bool {
	if !closeThread && isClosed(post) {
		return canOpen(post, userID, moderator)
	}

	return canClose(post, userID, moderator)
}

// sameLock reports whether newPost carries the very lock record oldPost has.
func sameLock(newPost, oldPost *model.Post) bool {
	return isClosed(newPost) &&
		propValue(newPost, propClosedBy) == propValue(oldPost, propClosedBy) &&
		propValue(newPost, propClosedAt) == propValue(oldPost, propClosedAt)
}

// closedPost returns a copy of the root post carrying the lock record.
func closedPost(root *model.Post, userID string, now int64) *model.Post {
	post := copyWithProps(root, func(props model.StringInterface) {
		props[propClosed] = closedValue
		props[propClosedBy] = userID
		props[propClosedAt] = now
	})
	return post
}

// openedPost returns a copy of the root post without the record; the other
// props stay as they were.
func openedPost(root *model.Post) *model.Post {
	return copyWithProps(root, func(props model.StringInterface) {
		delete(props, propClosed)
		delete(props, propClosedBy)
		delete(props, propClosedAt)
	})
}

// copyWithProps clones the post and gives it a props map of its own to change,
// so the post from the store is never touched.
func copyWithProps(root *model.Post, change func(props model.StringInterface)) *model.Post {
	post := root.Clone()
	post.Props = make(model.StringInterface, len(root.Props)+3)
	for key, value := range root.Props {
		post.Props[key] = value
	}

	change(post.Props)
	return post
}

// propValue reads a prop as a string for comparison. A time arrives as
// different Go types depending on where the post was decoded (int64 when the
// plugin has just set it, float64 when the server has sent it back), so
// numbers are compared by their decimal value.
func propValue(post *model.Post, key string) string {
	switch value := post.GetProp(key).(type) {
	case nil:
		return ""
	case string:
		return value
	case float64:
		return strconv.FormatFloat(value, 'f', -1, 64)
	case int64:
		return strconv.FormatInt(value, 10)
	case int:
		return strconv.Itoa(value)
	case json.Number:
		return value.String()
	default:
		return fmt.Sprint(value)
	}
}

// Messages handed back to the sender. Mattermost shows them as they are.

func closedReplyMessage(locale string) string {
	if isRussian(locale) {
		return "Обсуждение в этом треде закрыто: новые ответы не принимаются."
	}

	return "This thread is closed: new replies are not accepted."
}

func lockedEditMessage(locale string) string {
	if isRussian(locale) {
		return "Этот тред закрыт. Чтобы открыть его, используйте действие «Открыть обсуждение» в меню поста."
	}

	return `This thread is closed. To open it, use the "Open thread" action in the post menu.`
}

func isRussian(locale string) bool {
	return strings.HasPrefix(strings.ToLower(locale), "ru")
}
