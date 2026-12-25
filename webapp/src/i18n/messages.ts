// UI strings for the plugin itself. The dictionaries are the single source
// of truth: MessageId is derived from the English table, so every call site
// is compile-checked and the symmetry test (i18n/messages.test.ts) keeps the
// locales in lockstep.

export const messages = {
    en: {
        close_action: '🔒 Close thread',
        open_action: '🔓 Open thread',
        closed_badge: 'Discussion closed',
        closed_badge_title: 'The discussion in this thread is closed: new replies are not accepted.',
        reply_declined: 'This thread is closed: new replies are not accepted.',
    },
    ru: {
        close_action: '🔒 Закрыть обсуждение',
        open_action: '🔓 Открыть обсуждение',
        closed_badge: 'Обсуждение закрыто',
        closed_badge_title: 'Обсуждение в этом треде закрыто: новые ответы не принимаются.',
        reply_declined: 'Обсуждение в этом треде закрыто: новые ответы не принимаются.',
    },
} as const;

export type Locale = keyof typeof messages;

export type MessageId = keyof typeof messages.en;
