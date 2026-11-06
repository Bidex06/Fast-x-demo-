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

  // Fetch real-time price (Spot or Futures)
  useEffect(() => {
    if (!selectedSymbol) {
      setCurrentPrice(null);
      return;
    }
    let cancelled = false;
    const fetchPrice = async () => {
      try {
        const category = useFutures ? 'linear' : 'spot';
        const res = await fetch(
          `https://api.bybit.com/v5/market/tickers?category=${category}&symbol=${selectedSymbol}`
        );
        const data = await res.json();
        if (!cancelled && data?.retCode === 0 && data?.result?.list?.length > 0) {
          const price = parseFloat(data.result.list[0].ask1Price || data.result.list[0].lastPrice);
          if (!isNaN(price) && price > 0) setCurrentPrice(price);
        }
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
  }, [selectedSymbol, useFutures]);

  const selectedConnection = useMemo(
    () => connections.find((x) => x.id === connectionId) ?? null,
    [connections, connectionId]
  );

  const handleTrade = async (side: 'buy' | 'sell') => {
    if (!selectedConnection) {
      toast.error('Select a connected broker first');
      return;
    }
    if (!selectedSymbol) {
      toast.error('Select a trading symbol');
      return;
    }

    const hasSL = stopLoss.trim().length > 0;
    const hasTP = takeProfit.trim().length > 0;
    const useProtection = side === 'buy' && (hasSL || hasTP);

    let slValue: number | undefined;
    let tpValue: number | undefined;
    let entryPriceValue: number | undefined;

    if (useProtection) {
      if (currentPrice === null) {
        toast.error('Current price not available yet. Wait a moment and try again.');
        return;
      }
      entryPriceValue = parseFloat((currentPrice + 1).toFixed(1));

      if (hasSL) {
        slValue = parseFloat(stopLoss);
        if (isNaN(slValue) || slValue <= 0) {
          toast.error('Invalid stop-loss value.');
          return;
        }
        if (slValue >= entryPriceValue) {
          toast.error('Stop-loss must be below the entry price for a BUY.');
          return;
        }
      }
      if (hasTP) {
        tpValue = parseFloat(takeProfit);
        if (isNaN(tpValue) || tpValue <= 0) {
          toast.error('Invalid take-profit value.');
          return;
        }
        if (tpValue <= entryPriceValue) {
          toast.error('Take-profit must be above the entry price for a BUY.');
          return;
        }
      }
    }

    setLoading(side);
    try {
      const payload: Record<string, unknown> = {
        connectionId: selectedConnection.id,
        symbol: selectedSymbol,
        direction: side.toUpperCase(),
        orderType: useProtection ? 'Limit' : 'Market',
        useFutures: useFutures,
      };
      if (useProtection) {
        payload.entryPrice = entryPriceValue;
        if (slValue !== undefined) payload.stopLoss = slValue;
        if (tpValue !== undefined) payload.takeProfit = tpValue;
      }

      const response = await api.post('/trading/place-order', payload, {
        headers: { 'Idempotency-Key': crypto.randomUUID() },
      });

      if (response.data.success) {
        toast.success(
          useProtection
            ? `${side.toUpperCase()} ${selectedSymbol} submitted. Protection orders will be placed after the entry fills.`
            : `${side.toUpperCase()} ${selectedSymbol} submitted successfully.`
        );
      } else {
        toast.error(response.data.message || 'Order failed');
      }
    } catch (error: any) {
      toast.error(error.response?.data?.message || `Failed to ${side} ${selectedSymbol}`);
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
          <span style={{ color: '#9ca3af' }}>Current price</span>
          <span style={{ color: '#00d4ff', fontWeight: 600 }}>
            {currentPrice === null ? '...' : `${currentPrice.toFixed(2)} USDT`}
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
          Optional: protective stop-loss and take-profit. If set, the entry uses a Limit order and
          protection orders are placed after the fill.
        </p>

        <div style={{ display: 'flex', gap: '10px', marginBottom: '8px' }}>
          <div style={{ flex: 1 }}>
            <label style={{ ...labelStyle, fontSize: '12px' }}>Stop-loss (price)</label>
            <input
              type="number"
              step="0.1"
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
              step="0.1"
              value={takeProfit}
              onChange={(e) => setTakeProfit(e.target.value)}
              placeholder="e.g. 2555"
              style={inputStyle}
            />
          </div>
        </div>
        <p style={{ color: '#6b7280', fontSize: '12px', margin: 0 }}>
          Leave both empty to place a plain Market buy with no protection.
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