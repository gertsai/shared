// SPDX-License-Identifier: Apache-2.0
import { availableLanguageTags, setLanguageTag } from '$lib/i18n';

// Hydrate and render enhanced form results in the locale negotiated by the server.
const locale = availableLanguageTags.find((tag) => tag === document.documentElement.lang);
if (locale) setLanguageTag(locale);
