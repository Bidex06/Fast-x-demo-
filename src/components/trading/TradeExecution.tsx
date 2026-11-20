import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../services/api';

interface BrokerConnection {
  id: number;
  brokerName: string;
  isConnected: boolean;
  isTestnet: boolean;
  isLiveTradingEnabled: boolean;
}

interface MarketSymbol {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  exchange: string;
  market: string;
  status: string;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px',
  background: '#0a0a0f',
  border: '1px solid #2a2a3a',
  borderRadius: '8px',
  color: '#ffffff',
  outline: 'none',
  boxSizing: 'border-box',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  color: '#9ca3af',
  fontSize: '14px',
  marginBottom: '4px',
};

const formatPrice = (p: number) =>
  p.toLocaleString(undefined, { maximumFractionDigits: p >= 100 ? 2 : p >= 1 ? 4 : 8 });

export default function TradeExecution() {
  const [connections, setConnections] = useState<BrokerConnection[]>([]);
  const [connectionId, setConnectionId] = useState<number | null>(null);
  const [useFutures, setUseFutures] = useState(false);
  
  const [symbols, setSymbols] = useState<MarketSymbol[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSymbol, setSelectedSymbol] = useState('');
  const [selectedSymbolLabel, setSelectedSymbolLabel] = useState('');
  const [symbolOpen, setSymbolOpen] = useState(false);
  const symbolBoxRef = useRef<HTMLDivElement>(null);
  
  const [loading, setLoading] = useState<'buy' | 'sell' | null>(null);
  const [loadingSymbols, setLoadingSymbols] = useState(true);
  
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [currentPrice, setCurrentPrice] = useState<number | null>(null);

  // One idempotency key per order *intent*. The same key is re-used only when the identical
  // order is re-sent shortly after an unclear failure (timeout / network / 5xx), so a retry
  // can never create a duplicate. A clear answer (success or rejection) starts a fresh intent.
  const intentRef = useRef<{ fingerprint: string; key: string; createdAt: number } | null>(null);

  useEffect(() => {
    const fetchConnections = async () => {
      try {
        const response = await api.get<BrokerConnection[]>('/broker/connections');
        const connected = (response.data ?? []).filter((x) => x.isConnected);
        setConnections(connected);
        setConnectionId((current) => {
          if (current && connected.some((x) => x.id === current)) return current;
          return connected[0]?.id ?? null;
        });
      } catch (error) {
        console.error('Failed to fetch broker connections', error);
        toast.error('Failed to load broker connections');
      }
    };
    fetchConnections();
  }, []);

  // 1. RESET the form ONLY when the broker or market type changes
  useEffect(() => {
    setSymbols([]);
    setSelectedSymbol('');
    setSelectedSymbolLabel('');
    setSearchTerm('');
    setSymbolOpen(false);
    setStopLoss('');
    setTakeProfit('');
    setCurrentPrice(null);
  }, [connectionId, useFutures]);

  // 2. FETCH the symbols whenever the search term changes
  useEffect(() => {
    if (!connectionId) {
      setLoadingSymbols(false);
      return;
    }

    let cancelled = false;

    const fetchSymbols = async () => {
      setLoadingSymbols(true);
      try {
        const response = await api.get<MarketSymbol[]>('/trading/symbols', {
          params: {
            connectionId,
            market: useFutures ? 'futures' : 'spot',
            search: searchTerm || undefined,
          },
        });
        if (!cancelled) setSymbols(response.data ?? []);
      } catch (error: any) {
        if (!cancelled) {
          console.error('Failed to fetch symbols', error);
          toast.error(error.response?.data?.message || 'Failed to load trading pairs');
        }
      } finally {
        if (!cancelled) setLoadingSymbols(false);
      }
    };

    const timer = window.setTimeout(fetchSymbols, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [connectionId, useFutures, searchTerm]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const onMouseDown = (event: MouseEvent) => {
      if (symbolBoxRef.current && !symbolBoxRef.current.contains(event.target as Node)) {
        setSymbolOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  const pickSymbol = (item: MarketSymbol) => {
    setSelectedSymbol(item.symbol);
    setSelectedSymbolLabel(`${item.symbol} · ${item.baseAsset}/${item.quoteAsset}`);
    setSearchTerm('');
    setSymbolOpen(false);
  };

  const selectedConnection = useMemo(
    () => connections.find((x) => x.id === connectionId) ?? null,
    [connections, connectionId]
  );
  const brokerName = selectedConnection?.brokerName?.toLowerCase() ?? '';

  // Reference price from the SAME exchange as the selected broker.
  useEffect(() => {
    setCurrentPrice(null);
    if (!selectedSymbol || !brokerName) return;

    let cancelled = false;
    const fetchPrice = async () => {
      try {
        let price = NaN;
        const symbolParam = encodeURIComponent(selectedSymbol);

        if (brokerName === 'bybit') {
          const category = useFutures ? 'linear' : 'spot';
          const res = await fetch(
            `https://api.bybit.com/v5/market/tickers?category=${category}&symbol=${symbolParam}`
          );
          const data = await res.json();
          if (data?.retCode === 0 && data?.result?.list?.length > 0) {
            // Best ask is already on the exchange's price grid, so it is a valid limit price.
            price = parseFloat(data.result.list[0].ask1Price || data.result.list[0].lastPrice);
          }
        } else if (brokerName === 'binance') {
          const url = useFutures
            ? `https://fapi.binance.com/fapi/v1/ticker/price?symbol=${symbolParam}`
            : `https://api.binance.com/api/v3/ticker/price?symbol=${symbolParam}`;
          const res = await fetch(url);
          const data = await res.json();
          price = parseFloat(data?.price);
        }

        if (!cancelled && isFinite(price) && price > 0) setCurrentPrice(price);
      } catch {
        /* best effort */
      }
    };

    fetchPrice();
    const interval = window.setInterval(fetchPrice, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [selectedSymbol, useFutures, brokerName]);

  const handleTrade = async (side: 'buy' | 'sell') => {
    if (!selectedConnection) {
      toast.error('Select a connected broker first');
      return;
    }
    if (!selectedSymbol) {
      toast.error('Select a trading symbol');
      return;
    }

    const isBybit = selectedConnection.brokerName.toLowerCase() === 'bybit';
    const hasSL = stopLoss.trim().length > 0;
    const hasTP = takeProfit.trim().length > 0;
    const wantsProtection = hasSL || hasTP;

    // The server refuses SL/TP on a Spot SELL (it only closes coins you already hold).
    // Say so, instead of silently sending an unprotected order.
    if (wantsProtection && side === 'sell' && !useFutures) {
      toast.error(
        'Stop-loss / take-profit cannot be attached to a Spot SELL. Clear those fields, or use Futures to open a protected short.'
      );
      return;
    }

    let slValue: number | undefined;
    let tpValue: number | undefined;

    if (hasSL) {
      slValue = parseFloat(stopLoss);
      if (!isFinite(slValue) || slValue <= 0) {
        toast.error('Invalid stop-loss value.');
        return;
      }
    }
    if (hasTP) {
      tpValue = parseFloat(takeProfit);
      if (!isFinite(tpValue) || tpValue <= 0) {
        toast.error('Invalid take-profit value.');
        return;
      }
    }

    // Orientation check that needs no price feed. The server checks both levels against the
    // real entry price and rejects the order before it is sent if either is on the wrong side.
    if (slValue !== undefined && tpValue !== undefined) {
      if (side === 'buy' && slValue >= tpValue) {
        toast.error('For a BUY the stop-loss must be below the take-profit.');
        return;
      }
      if (side === 'sell' && slValue <= tpValue) {
        toast.error('For a SELL (short) the stop-loss must be above the take-profit.');
        return;
      }
    }

    // Only Bybit Spot needs a Limit entry for protected orders. Everything else enters at
    // market and the server fetches its own reference price, so no price is guessed here.
    const useLimitEntry = wantsProtection && isBybit && !useFutures;
    let entryPriceValue: number | undefined;
    if (useLimitEntry) {
      if (currentPrice === null) {
        toast.error('Current price not available yet. Wait a moment and try again.');
        return;
      }
      entryPriceValue = currentPrice;
    }

    const payload: Record<string, unknown> = {
      connectionId: selectedConnection.id,
      symbol: selectedSymbol,
      direction: side.toUpperCase(),
      orderType: useLimitEntry ? 'Limit' : 'Market',
      useFutures: useFutures,
    };
    if (entryPriceValue !== undefined) payload.entryPrice = entryPriceValue;
    if (slValue !== undefined) payload.stopLoss = slValue;
    if (tpValue !== undefined) payload.takeProfit = tpValue;

    // Re-use the key only for the identical order re-sent within 2 minutes.
    const fingerprint = JSON.stringify(payload);
    const now = Date.now();
    if (
      !intentRef.current ||
      intentRef.current.fingerprint !== fingerprint ||
      now - intentRef.current.createdAt > 120_000
    ) {
      intentRef.current = { fingerprint, key: crypto.randomUUID(), createdAt: now };
    }
    const idempotencyKey = intentRef.current.key;

    setLoading(side);
    try {
      const response = await api.post('/trading/place-order', payload, {
        headers: { 'Idempotency-Key': idempotencyKey },
      });

      // The server gave a clear answer (accepted or rejected): next click is a new order.
      intentRef.current = null;

      if (response.data.success) {
        toast.success(
          wantsProtection
            ? `${side.toUpperCase()} ${selectedSymbol} submitted. Protection orders will be placed after the entry fills.`
            : `${side.toUpperCase()} ${selectedSymbol} submitted successfully.`
        );
      } else {
        toast.error(response.data.message || 'Order failed');
      }
    } catch (error: any) {
      const status = error?.response?.status;
      const clearAnswer = typeof status === 'number' && status < 500;
      if (clearAnswer) intentRef.current = null;

      toast.error(
        error.response?.data?.message ||
          (clearAnswer
            ? `Failed to ${side} ${selectedSymbol}`
            : 'No clear answer from the server. Check Order activity before retrying. Pressing the button again re-sends the same order safely.')
      );
    } finally {
      setLoading(null);
    }
  };

  return (
    <div style={{ background: '#14141e', border: '1px solid #2a2a3a', borderRadius: '12px', padding: '20px' }}>
      <h3 style={{ color: '#ffffff', marginBottom: '4px' }}>Trade</h3>
      <p style={{ color: '#9ca3af', fontSize: '14px', marginBottom: '16px' }}>
        Real exchange symbols. Order quantity is calculated server-side from your risk settings.
      </p>

      <div style={{ marginBottom: '12px' }}>
        <label style={labelStyle}>Broker</label>
        <select
          value={connectionId ?? ''}
          onChange={(e) => setConnectionId(Number(e.target.value))}
          disabled={connections.length === 0}
          style={inputStyle}
        >
          {connections.length === 0 ? (
            <option value="">No connected brokers</option>
          ) : (
            connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.brokerName} · {c.isTestnet ? 'TESTNET' : 'LIVE'}
              </option>
            ))
          )}
        </select>
      </div>

      {/* Spot / Futures Toggle */}
      <div style={{ marginBottom: '12px' }}>
        <label style={labelStyle}>Market Type</label>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={() => setUseFutures(false)}
            style={{
              flex: 1, padding: '10px', borderRadius: '8px', fontWeight: 600, cursor: 'pointer',
              border: !useFutures ? '1px solid #00d4ff' : '1px solid #2a2a3a',
              background: !useFutures ? 'rgba(0, 212, 255, 0.1)' : '#0a0a0f',
              color: !useFutures ? '#00d4ff' : '#9ca3af',
            }}
          >
            Spot
          </button>
          <button
            onClick={() => setUseFutures(true)}
            style={{
              flex: 1, padding: '10px', borderRadius: '8px', fontWeight: 600, cursor: 'pointer',
              border: useFutures ? '1px solid #00d4ff' : '1px solid #2a2a3a',
              background: useFutures ? 'rgba(0, 212, 255, 0.1)' : '#0a0a0f',
              color: useFutures ? '#00d4ff' : '#9ca3af',
            }}
          >
            Futures
          </button>
        </div>
      </div>

      {/* Custom Searchable Dropdown */}
      <div style={{ marginBottom: '12px' }} ref={symbolBoxRef}>
        <label style={labelStyle}>Symbol</label>
        <div style={{ position: 'relative' }}>
          <input
            type="text"
            value={symbolOpen ? searchTerm : selectedSymbolLabel}
            onFocus={() => setSymbolOpen(true)}
            onClick={() => setSymbolOpen(true)}
            onChange={(e) => {
              setSearchTerm(e.target.value.toUpperCase());
              setSymbolOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setSymbolOpen(false);
              if (e.key === 'Enter' && symbolOpen && symbols[0]) {
                e.preventDefault();
                pickSymbol(symbols[0]);
              }
            }}
            placeholder={selectedSymbolLabel || 'Search BTC, ETH, SOL...'}
            disabled={!connectionId}
            autoComplete="off"
            style={{
              ...inputStyle,
              borderColor: selectedSymbol ? '#00d4ff' : '#2a2a3a',
              color: selectedSymbol && !symbolOpen ? '#00d4ff' : '#ffffff',
              cursor: 'pointer'
            }}
          />

          {symbolOpen && (
            <div
              style={{
                position: 'absolute',
                top: '100%',
                left: 0,
                right: 0,
                marginTop: '4px',
                maxHeight: '200px',
                overflowY: 'auto',
                background: '#0a0a0f',
                border: '1px solid #2a2a3a',
                borderRadius: '8px',
                zIndex: 10
              }}
            >
              {loadingSymbols ? (
                <div style={{ padding: '10px', color: '#9ca3af' }}>Loading symbols...</div>
              ) : symbols.length === 0 ? (
                <div style={{ padding: '10px', color: '#9ca3af' }}>No symbols found</div>
              ) : (
                <>
                  {symbols.slice(0, 100).map((item) => (
                    <div
                      key={item.symbol}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pickSymbol(item);
                      }}
                      style={{
                        padding: '10px',
                        cursor: 'pointer',
                        color: item.symbol === selectedSymbol ? '#00d4ff' : '#ffffff',
                        background: item.symbol === selectedSymbol ? 'rgba(0, 212, 255, 0.1)' : 'transparent'
                      }}
                    >
                      {item.symbol} · {item.baseAsset}/{item.quoteAsset}
                    </div>
                  ))}
                  {symbols.length > 100 && (
                    <div style={{ padding: '8px 10px', color: '#6b7280', fontSize: '12px' }}>
                      Showing first 100 - keep typing to narrow down.
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {selectedSymbol && (
        <div
          style={{
            marginBottom: '12px',
            padding: '10px 12px',
            background: '#0a0a0f',
            border: '1px solid #2a2a3a',
            borderRadius: '8px',
            fontSize: '13px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ color: '#9ca3af' }}>Market price ({selectedConnection?.brokerName ?? 'exchange'})</span>
          <span style={{ color: '#00d4ff', fontWeight: 600 }}>
            {currentPrice === null ? '...' : `${formatPrice(currentPrice)} USDT`}
          </span>
        </div>
      )}

      <div
        style={{
          marginBottom: '12px',
          padding: '12px',
          background: '#0a0a0f',
          border: '1px dashed #2a2a3a',
          borderRadius: '8px',
        }}
      >
        <p style={{ color: '#9ca3af', fontSize: '13px', margin: '0 0 10px 0' }}>
          Optional: protective stop-loss and take-profit, placed after the entry fills. BUY: stop-loss
          below, take-profit above. Futures SELL (short): stop-loss above, take-profit below. Not
          available on Spot SELL.
        </p>

        <div style={{ display: 'flex', gap: '10px', marginBottom: '8px' }}>
          <div style={{ flex: 1 }}>
            <label style={{ ...labelStyle, fontSize: '12px' }}>Stop-loss (price)</label>
            <input
              type="number"
              step="any"
              value={stopLoss}
              onChange={(e) => setStopLoss(e.target.value)}
              placeholder="e.g. 2455"
              style={inputStyle}
            />
          </div>
          <div style={{ flex: 1 }}>
            <label style={{ ...labelStyle, fontSize: '12px' }}>Take-profit (price)</label>
            <input
              type="number"
              step="any"
              value={takeProfit}
              onChange={(e) => setTakeProfit(e.target.value)}
              placeholder="e.g. 2555"
              style={inputStyle}
            />
          </div>
        </div>
        <p style={{ color: '#6b7280', fontSize: '12px', margin: 0 }}>
          Leave both empty for a plain market order with no protection.
        </p>
      </div>

      <div style={{ display: 'flex', gap: '12px' }}>
        <button
          onClick={() => handleTrade('buy')}
          disabled={loading !== null || !selectedConnection || !selectedSymbol}
          style={{
            flex: 1,
            padding: '12px',
            background: '#00d4aa',
            color: '#0a0a0f',
            fontWeight: '600',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
            opacity: loading === 'buy' ? 0.6 : 1,
          }}
        >
          {loading === 'buy' ? 'Buying...' : `Buy ${useFutures ? '(Futures)' : ''}`}
        </button>
        <button
          onClick={() => handleTrade('sell')}
          disabled={loading !== null || !selectedConnection || !selectedSymbol}
          style={{
            flex: 1,
            padding: '12px',
            background: '#ff4757',
            color: '#ffffff',
            fontWeight: '600',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
            opacity: loading === 'sell' ? 0.6 : 1,
          }}
        >
          {loading === 'sell' ? 'Selling...' : `Sell ${useFutures ? '(Futures)' : ''}`}
        </button>
      </div>
    </div>
  );
}          