import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../services/api';
import { useSignalR } from '../../hooks/useSignalR';

interface Signal {
  id?: number;
  symbol?: string;
  action: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  price?: number;
  reason?: string;
  generatedAt?: string;
  wasExecuted?: boolean;
  trend?: string;
  rsi?: number;
  bias15m?: string;
  bias1h?: string;
}

const TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];

export default function SignalDisplay({ symbol = 'BTCUSDT' }: { symbol?: string }) {
  const [signal, setSignal] = useState<Signal | null>(null);
  const [loading, setLoading] = useState(false);
  const [timeframe, setTimeframe] = useState('15m');
  const [useFutures, setUseFutures] = useState(false);
  const [connectionId, setConnectionId] = useState<number | null>(null);
  
  const { connection } = useSignalR();

  // Load connection ID for manual analysis
  useEffect(() => {
    const loadConnection = async () => {
      try {
        const response = await api.get('/broker/connections');
        const connected = (response.data ?? []).filter((x: any) => x.isConnected);
        connected.sort((a: any, b: any) => new Date(b.lastConnectedAt ?? 0).getTime() - new Date(a.lastConnectedAt ?? 0).getTime());
        setConnectionId(connected[0]?.id ?? null);
      } catch {
        setConnectionId(null);
      }
    };
    loadConnection();
  }, []);

  const fetchLastSignal = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get('/trading/signal', { params: { symbol } });
      setSignal(response.data ? (response.data as Signal) : null);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to fetch last signal');
    } finally {
      setLoading(false);
    }
  }, [symbol]);

  useEffect(() => {
    fetchLastSignal();
  }, [fetchLastSignal]);

  // Handle Live SignalR updates from the background bots
  useEffect(() => {
    if (!connection) return;
    const handleNewSignal = (incoming: Signal) => {
      if (incoming.symbol && incoming.symbol.toUpperCase() !== symbol.toUpperCase()) return;
      setSignal(incoming);
    };
    connection.on('NewSignal', handleNewSignal);
    return () => connection.off('NewSignal', handleNewSignal);
  }, [connection, symbol]);

  // MANUAL ANALYZE FUNCTION
  const handleAnalyze = async () => {
    if (!connectionId) {
      toast.error('No connected broker found. Connect one in Settings first.');
      return;
    }

    setLoading(true);
    try {
      const response = await api.post('/trading/analyze', {
        symbol,
        timeframe,
        useFutures,
        connectionId
      });

      setSignal({
        action: response.data.action,
        confidence: response.data.confidence,
        price: response.data.price,
        reason: response.data.reason,
        trend: response.data.trend,
        rsi: response.data.rsi,
        bias15m: response.data.bias15m,
        bias1h: response.data.bias1h,
        symbol: symbol,
        generatedAt: new Date().toISOString()
      });
      
      toast.success('Analysis complete!');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const actionColor =
    signal?.action === 'BUY' ? '#10b981' : signal?.action === 'SELL' ? '#ef4444' : '#f59e0b';

  return (
    <div style={{ background: '#14141e', border: '1px solid #2a2a3a', borderRadius: '12px', padding: '24px' }}>
      
      {/* Header & Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <h3 style={{ color: '#ffffff', fontSize: '20px', fontWeight: 600, margin: 0 }}>
          Technical Analysis
        </h3>
        
        <div style={{ display: 'flex', gap: '8px' }}>
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            style={{ padding: '6px', background: '#0a0a0f', color: '#fff', border: '1px solid #2a2a3a', borderRadius: '6px', outline: 'none' }}
          >
            {TIMEFRAMES.map(tf => <option key={tf} value={tf}>{tf}</option>)}
          </select>

          <button
            onClick={() => setUseFutures(!useFutures)}
            style={{ padding: '6px 12px', background: useFutures ? 'rgba(0, 212, 255, 0.2)' : '#0a0a0f', color: useFutures ? '#00d4ff' : '#9ca3af', border: '1px solid #2a2a3a', borderRadius: '6px', cursor: 'pointer', fontSize: '13px' }}
          >
            {useFutures ? 'Futures' : 'Spot'}
          </button>
          
          <button
            onClick={handleAnalyze}
            disabled={loading}
            style={{ padding: '6px 16px', background: '#00d4ff', color: '#0a0a0f', fontWeight: 600, border: 'none', borderRadius: '6px', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.6 : 1 }}
          >
            {loading ? 'Analyzing...' : 'Analyze Now'}
          </button>
        </div>
      </div>

      {!signal ? (
        <p style={{ color: '#9ca3af' }}>Select a timeframe and click Analyze to run the strategy.</p>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: '12px' }}>
            <span style={{ fontSize: '36px', fontWeight: 700, color: actionColor }}>{signal.action}</span>
            <span style={{ color: '#9ca3af' }}>Confidence: {Math.round(signal.confidence)}%</span>
          </div>

          <div style={{ marginTop: '16px', display: 'grid', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fff' }}>
              <span style={{ color: '#9ca3af' }}>Price:</span>
              <span>${signal.price?.toLocaleString()}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fff' }}>
              <span style={{ color: '#9ca3af' }}>Trend:</span>
              <span>{signal.trend}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fff' }}>
              <span style={{ color: '#9ca3af' }}>RSI:</span>
              <span>{signal.rsi?.toFixed(1)}</span>
            </div>
            
            {(signal.bias15m || signal.bias1h) && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fff', borderTop: '1px solid #2a2a3a', paddingTop: '8px', marginTop: '4px' }}>
                <span style={{ color: '#9ca3af' }}>HTF Bias (15m / 1h):</span>
                <span style={{ color: '#00d4ff' }}>{signal.bias15m} / {signal.bias1h}</span>
              </div>
            )}
          </div>

          {signal.reason && (
            <p style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px solid #2a2a3a', color: '#9ca3af', fontSize: '13px', lineHeight: 1.5 }}>
              {signal.reason}
            </p>
          )}
        </>
      )}
    </div>
  );
} 