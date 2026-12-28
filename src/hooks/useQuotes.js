import { useClients } from './useClients.js';
import { resolveQuoteClients } from '../utils/quoteClients.js';
import { migrateQuoteTaxes, preserveLegacyQuoteTotal } from '../utils/quoteTaxMigration.js';
import { replaceUpdatedQuote } from '../utils/quoteUpdates.js';
import { useEffect, useMemo, useState } from 'react';
import { createQuote, deleteQuote, duplicateQuote, getQuotes, updateQuote, updateQuoteApproval, updateQuoteCondition } from '../services/quotes.js';
import { fetchQuoteHistory, hasQuoteSheetConfig } from '../services/quoteSheet.js';

const toNumber = (val) => {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const str = val.toString();
  const cleaned = str.replace(/[^0-9,.\-]/g, '');
  if (!cleaned) return 0;
  if (cleaned.includes('.') && cleaned.includes(',')) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    const num = Number(normalized);
    return Number.isNaN(num) ? 0 : num;
  }
  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');
  let decimalSep = -1;
  if (lastDot > lastComma) decimalSep = lastDot;
  if (lastComma > lastDot) decimalSep = lastComma;
  if (decimalSep === -1) {
    const num = Number(cleaned.replace(/[.,]/g, ''));
    return Number.isNaN(num) ? 0 : num;
  }
  const intPart = cleaned.slice(0, decimalSep).replace(/[.,]/g, '');
  const decPart = cleaned.slice(decimalSep + 1);
  const num = Number(`${intPart}.${decPart}`);
  return Number.isNaN(num) ? 0 : num;
};

const normalizeLegacyWaitingStatus = (value) => {
  const normalized = value?.toString().normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
  return normalized?.includes('aguard') ? 'Enviado' : value;
};

const resolveSynchronizedStatus = (status, approvalStatus, condition) => {
  const normalizedCondition = condition?.toString().normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
  if (normalizedCondition?.includes('conclu')) return 'Concluído';
  const normalizedApproval = approvalStatus?.toString().normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
  if (normalizedApproval?.includes('aguard')) return 'Enviado';
  return normalizeLegacyWaitingStatus(status);
};

export const useQuotes = () => {
  const [quotes, setQuotes] = useState([]);
  const { clients, refresh: refreshClients } = useClients();
  const [syncInfo, setSyncInfo] = useState({ status: 'idle', lastSync: null, error: null });

  const buildKey = (quote) => (quote?.poNumber ? `po-${quote.poNumber}` : quote?.id || crypto.randomUUID());
  const preferNonEmpty = (localValue, remoteValue) => {
    if (Array.isArray(localValue)) return localValue.length ? localValue : remoteValue;
    if (typeof localValue === 'string') return localValue.trim().length ? localValue : remoteValue;
    if (localValue === undefined || localValue === null) return remoteValue;
    return localValue;
  };

  const mergeQuote = (remote, local) => {
    const merged = { ...remote, ...local };
    return {
      ...merged,
      financialMetadata: remote?.financialMetadata || local?.financialMetadata,
      poNumber: local?.poNumber || remote?.poNumber,
      status: resolveSynchronizedStatus(
        remote?.status || local?.status,
        remote?.approvalStatus || local?.approvalStatus,
        remote?.condition || local?.condition,
      ),
      approvalStatus: remote?.approvalStatus || local?.approvalStatus,
      condition: remote?.condition || local?.condition,
      category: remote?.category || local?.category,
      responsible: remote?.responsible || local?.responsible,
      total: remote?.total ?? local?.total,
      subtotal: remote?.subtotal ?? local?.subtotal,
      totalNumber: remote?.total ?? local?.total ?? remote?.totalNumber ?? local?.totalNumber,
      legacyTotalAdjustment: remote?.legacyTotalAdjustment ?? local?.legacyTotalAdjustment,
      createdAt: remote?.createdAt || local?.createdAt,
      validUntil: remote?.validUntil || local?.validUntil,
      items: preferNonEmpty(local?.items, remote?.items) || [],
      clientId: preferNonEmpty(local?.clientId, remote?.clientId) || '',
      clientName: preferNonEmpty(local?.clientName, remote?.clientName) || '',
      clientCompany: preferNonEmpty(local?.clientCompany, remote?.clientCompany) || '',
      createdBy: preferNonEmpty(local?.createdBy, remote?.createdBy) || '',
      createdByEmail: preferNonEmpty(local?.createdByEmail, remote?.createdByEmail) || '',
      updatedBy: preferNonEmpty(local?.updatedBy, remote?.updatedBy) || '',
      updatedByEmail: preferNonEmpty(local?.updatedByEmail, remote?.updatedByEmail) || '',
      updatedAt: preferNonEmpty(local?.updatedAt, remote?.updatedAt) || '',
      source: remote?.source || local?.source || 'local',
      notes: preferNonEmpty(local?.notes, remote?.notes) || '',
      scope: preferNonEmpty(local?.scope, remote?.scope) || '',
      clientEmail: preferNonEmpty(local?.clientEmail, remote?.clientEmail) || '',
      clientPhone: preferNonEmpty(local?.clientPhone, remote?.clientPhone) || '',
      contactName: preferNonEmpty(local?.contactName, remote?.contactName) || '',
      contactPhone: preferNonEmpty(local?.contactPhone, remote?.contactPhone) || '',
      contactEmail: preferNonEmpty(local?.contactEmail, remote?.contactEmail) || '',
      deliveryTime: preferNonEmpty(local?.deliveryTime, remote?.deliveryTime) || '',
      teamExecutionDays: local?.teamExecutionDays ?? remote?.teamExecutionDays ?? '',
      paymentTerms: preferNonEmpty(local?.paymentTerms, remote?.paymentTerms) || '',
      discountValue: local?.discountValue ?? remote?.discountValue ?? 0,
      taxRate: local?.taxRate ?? remote?.taxRate ?? 0,
      serviceTaxRate: local?.serviceTaxRate ?? remote?.serviceTaxRate ?? local?.taxRate ?? remote?.taxRate ?? 0,
      materialMarginRate: local?.materialMarginRate ?? remote?.materialMarginRate ?? 0,
      materialPriceIsCost: local?.materialPriceIsCost ?? remote?.materialPriceIsCost ?? false,
    };
  };

  const loadQuotes = async () => {
    const local = (getQuotes() || []).map((q) => ({
      ...q,
      status: resolveSynchronizedStatus(q?.status, q?.approvalStatus, q?.condition),
      source: q?.source || 'local',
    }));
    let merged = local;
    if (hasQuoteSheetConfig) {
      setSyncInfo((prev) => ({ ...prev, status: 'loading', error: null }));
    } else {
      setSyncInfo((prev) => ({ ...prev, status: 'local', error: null }));
    }

    if (hasQuoteSheetConfig) {
      try {
        const history = await fetchQuoteHistory();
        const mapped = history.map((h, idx) => {
          const details = h.details || {};
          const sheetApproval = h.approval || '';
          const totalNumber = toNumber(details.total ?? details.totalNumber ?? details.subtotal ?? h.totalNumber ?? h.total);
          const approvalStatus = sheetApproval || details.approvalStatus || '';
          const condition = h.condition || details.condition || '';
          return migrateQuoteTaxes({
            id: details.id || `po-${h.poNumber || idx}-${h.clientName || ''}`,
            poNumber: details.poNumber || h.poNumber,
            financialMetadata: h.financialMetadata,
            clientId: details.clientId || h.clientId || '',
            clientName: details.clientName || h.clientName || '',
            clientCompany: details.clientCompany || h.clientName || '',
            clientEmail: details.clientEmail || '',
            clientPhone: details.clientPhone || '',
            contactName: details.contactName || '',
            contactPhone: details.contactPhone || '',
            contactEmail: details.contactEmail || '',
            title: details.title || h.title || '',
            status: resolveSynchronizedStatus(details.status || h.status || 'Enviado', approvalStatus, condition),
            createdAt: details.createdAt || h.date || '',
            validUntil: details.validUntil || h.date || '',
            createdBy: details.createdBy || '',
            createdByEmail: details.createdByEmail || '',
            updatedBy: details.updatedBy || '',
            updatedByEmail: details.updatedByEmail || '',
            updatedAt: details.updatedAt || '',
            subtotal: details.subtotal ?? totalNumber,
            total: details.total ?? totalNumber,
            totalNumber: details.total ?? details.totalNumber ?? totalNumber,
            items: Array.isArray(details.items) ? details.items : [],
            notes: details.notes || h.notes || '',
            approvalStatus,
            condition,
            category: details.category || h.category || '',
            responsible: details.responsible || h.responsible || '',
            deliveryTime: details.deliveryTime || '',
            teamExecutionDays: details.teamExecutionDays ?? '',
            paymentTerms: details.paymentTerms || '',
            discountValue: details.discountValue ?? 0,
            taxRate: details.taxRate ?? 0,
            taxPolicyVersion: details.taxPolicyVersion,
            legacyTotalAdjustment: details.legacyTotalAdjustment,
            serviceTaxRate: details.serviceTaxRate ?? details.taxRate ?? 0,
            materialMarginRate: details.materialMarginRate ?? 0,
            materialPriceIsCost: details.materialPriceIsCost === true,
            scope: details.scope || '',
            source: details.source || 'sheet',
            totalRaw: details.totalRaw || h.total || '',
          });
        });
        // Mescla mantendo locais criados (prioridade local)
        const byKey = new Map();
        mapped.forEach((q) => byKey.set(buildKey(q), q));
        local.forEach((q) => {
          const key = buildKey(q);
          const existing = byKey.get(key);
          byKey.set(key, existing ? mergeQuote(existing, q) : q);
        });
        merged = Array.from(byKey.values());
        setSyncInfo({ status: 'success', lastSync: new Date().toISOString(), error: null });
      } catch (error) {
        console.warn('[useQuotes] Falha ao carregar historico da planilha', error);
        setSyncInfo((prev) => ({ ...prev, status: 'error', error: 'Falha ao atualizar a planilha.' }));
      }
    }

    merged = merged.map((quote) => preserveLegacyQuoteTotal(migrateQuoteTaxes(quote)));
    setQuotes(merged);
    return merged;
  };

  useEffect(() => {
    loadQuotes();
  }, []);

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
    await refreshClients();
    return loadQuotes();
  };

  const resolvedQuotes = useMemo(() => resolveQuoteClients(quotes, clients), [quotes, clients]);

  return { quotes: resolvedQuotes, syncInfo, addQuote, editQuote, editApproval, editCondition, cloneQuote, removeQuote, refreshQuotes: refreshAllQuotes };
};
