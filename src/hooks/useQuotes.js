import { useClients } from './useClients.js';
import { resolveQuoteClients } from '../utils/quoteClients.js';
import { replaceUpdatedQuote } from '../utils/quoteUpdates.js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createQuote, deleteQuote, duplicateQuote, getQuotes, updateQuote, updateQuoteApproval, updateQuoteCondition } from '../services/quotes.js';
import { hasQuoteSheetConfig } from '../services/quoteSheet.js';
import { loadQuoteSnapshot } from '../services/quoteLoader.js';

export const useQuotes = () => {
  const [quotes, setQuotes] = useState([]);
  const { clients, refresh: refreshClients } = useClients();
  const [syncInfo, setSyncInfo] = useState({ status: hasQuoteSheetConfig ? 'loading' : 'local', lastSync: null, error: null });

  const applySnapshot = useCallback((snapshot) => {
    setQuotes(snapshot.quotes);
    setSyncInfo(previous => ({ ...snapshot.syncInfo, lastSync: snapshot.syncInfo.lastSync ?? previous.lastSync }));
    return snapshot.quotes;
  }, []);

  const loadQuotes = useCallback(async () => applySnapshot(await loadQuoteSnapshot()), [applySnapshot]);

  useEffect(() => {
    let active = true;
    loadQuoteSnapshot().then(snapshot => {
      if (active) applySnapshot(snapshot);
    });
    return () => { active = false; };
  }, [applySnapshot]);

  const addQuote = async (payload) => {
    const created = await createQuote(payload);
    setQuotes((prev) => [created, ...prev]);
    return created;
  };

  const editQuote = async (quoteOrId, updates) => {
    const baseQuote = typeof quoteOrId === 'object' && quoteOrId ? quoteOrId : null;
    const id = baseQuote ? baseQuote.id : quoteOrId;
    const updated = await updateQuote(id, updates, baseQuote);
    setQuotes(prev => replaceUpdatedQuote(prev, updated));
    return updated;
  };

  const editApproval = async (quoteOrId, approvalStatus) => {
    const updated = await updateQuoteApproval(quoteOrId, approvalStatus);
    setQuotes(prev => replaceUpdatedQuote(prev, updated));
    return updated;
  };

  const editCondition = async (quoteOrId, condition) => {
    const updated = await updateQuoteCondition(quoteOrId, condition);
    setQuotes(prev => replaceUpdatedQuote(prev, updated));
    return updated;
  };

  const cloneQuote = (id) => {
    const clone = duplicateQuote(id);
    setQuotes(getQuotes());
    return clone;
  };

  const removeQuote = async (quoteOrId) => {
    const baseQuote = typeof quoteOrId === 'object' && quoteOrId ? quoteOrId : null;
    const id = baseQuote ? baseQuote.id : quoteOrId;
    const poNumber = baseQuote ? baseQuote.poNumber : undefined;
    setQuotes((prev) =>
      prev.filter(
        (q) =>
          q.id !== id && (!poNumber || q.poNumber?.toString() !== poNumber.toString()),
      ),
    );
    await deleteQuote(id, poNumber);
    await loadQuotes();
  };

  const refreshAllQuotes = async () => {
    setSyncInfo(previous => ({ ...previous, status: hasQuoteSheetConfig ? 'loading' : 'local', error: null }));
    await refreshClients();
    return loadQuotes();
  };

  const resolvedQuotes = useMemo(() => resolveQuoteClients(quotes, clients), [quotes, clients]);

  return { quotes: resolvedQuotes, syncInfo, addQuote, editQuote, editApproval, editCondition, cloneQuote, removeQuote, refreshQuotes: refreshAllQuotes };
};
