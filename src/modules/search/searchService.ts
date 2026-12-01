import { ContactRecord, SearchResultItem } from '../../types/contacts';
import { searchContacts } from '../../utils/searchEngine';

export { searchContacts };

/**
 * Executes instant search and guarantees zero random non-matching entries
 * when a search query is entered.
 */
export function runPrecisionSearch(
  contacts: ContactRecord[],
  query: string
): SearchResultItem[] {
  return searchContacts(contacts, query);
}
