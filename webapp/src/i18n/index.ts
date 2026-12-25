import {useSelector} from 'react-redux';

import {messages, type Locale, type MessageId} from './messages';

import {getCurrentUserLocale} from '../utils/posts';

// Fallback chain: unknown locale -> en -> the key itself.
export function translate(locale: string, id: MessageId): string {
    const table = messages[locale as Locale] ?? messages.en;
    return table[id] ?? messages.en[id] ?? id;
}

// Resolves the user's Mattermost locale from the store so components
// re-render live when the language changes.
export function useTranslation(): (id: MessageId) => string {
    const locale = useSelector(getCurrentUserLocale);
    return (id: MessageId) => translate(locale, id);
}
