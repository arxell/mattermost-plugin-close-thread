package main

import (
	"strings"

	"github.com/mattermost/mattermost/server/public/model"
)

// configuration is the plugin's settings in the System Console. LoadPluginConfiguration
// fills it by the lower-cased setting keys, hence the tags.
type configuration struct {
	Moderators string `json:"moderators"`

	// moderators is the setting as a lookup set (see parseModerators).
	moderators map[string]struct{}
}

func (c *configuration) compile() {
	c.moderators = parseModerators(c.Moderators)
}

// parseModerators turns the setting into a lookup set of user IDs and
// usernames, separated by commas or new lines. Everything is lower-cased:
// usernames match without regard to case, and IDs contain no upper case.
func parseModerators(setting string) map[string]struct{} {
	set := make(map[string]struct{})
	for _, entry := range strings.FieldsFunc(setting, func(r rune) bool {
		return r == ',' || r == '\n' || r == '\r' || r == ';' || r == ' ' || r == '\t'
	}) {
		if entry = strings.ToLower(strings.TrimSpace(entry)); entry != "" {
			set[entry] = struct{}{}
		}
	}

	return set
}

// isModerator reports whether the user may close and open any thread: system
// admins always, and the accounts listed in the plugin settings, by ID or by
// username.
func isModerator(user *model.User, configuration *configuration) bool {
	if user.IsSystemAdmin() {
		return true
	}

	if configuration == nil || configuration.moderators == nil {
		return false
	}

	_, byID := configuration.moderators[user.Id]
	_, byUsername := configuration.moderators[strings.ToLower(user.Username)]
	return byID || byUsername
}
