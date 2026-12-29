import { useEffect, useMemo, useState } from 'react';
import { useParams, Link, Navigate, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

import Sidebar from '../components/common/Sidebar';
import PerformanceChart from '../components/dashboard/PerformanceChart';
import { api } from '../services/api';

interface BotDetail {
  id: number;
  name: string;
  strategy: string;
  timeframe: string;
  brokerName?: string | null;
  useFutures: boolean;
  isEnabled: boolean;
  isRunning: boolean;
  trackedSymbols: { symbol: string; exchange: string }[];
}

interface Trade {
  id: number;
  symbol: string;
  direction: string;
  entryPrice: number;
  exitPrice?: number | null;
  quantity: number;
  entryTime: string;
  exitTime?: string | null;
  profitLoss?: number | null;
  profitLossPercentage?: number | null;
  status: string;
  brokerName?: string | null;
  botId?: number | null;
}

interface ActivityItem {
  action: string;
  details: string;
  createdAt: string;
}

const PAGE_SIZE = 20;

const ACTIVITY_LABELS: Record<string, string> = {
  AutoTradeExecutionAccepted: 'Order accepted',
  AutoTradeExecutionBlocked: 'Order rejected',
  AutoTradeSignalBlocked: 'Signal skipped',
  AutoTradeExecutionAttempt: 'Order attempt',
  AutoTradeExecutionPersistenceWarning: 'Order accepted, needs reconciliation',
  AutoTradePositionClosing: 'Closing position (opposite signal)',
  AutoTradePositionCloseFailed: 'Could not close position',
  ProtectionOrdersPartialFailure: 'Stop-loss / take-profit problem'
};

function activityColor(action: string): string {
  if (action.includes('Accepted')) return '#10b981';
  if (action.includes('Blocked') || action.includes('Failed') || action.includes('Failure')) return '#ef4444';
  return '#9ca3af';
}

function parseUtcDate(value: string): Date {
  return new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`);
}

export default function Analytics() {
  const { botId } = useParams<{ botId: string }>();
  const navigate = useNavigate();

  const [allBots, setAllBots] = useState<BotDetail[]>([]);
  const [botsLoaded, setBotsLoaded] = useState(false);
  const [activity, setActivity] = useState<ActivityItem[]>([]);

  const [bot, setBot] = useState<BotDetail | null>(null);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [history, setHistory] = useState<Trade[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let mounted = true;
    api
      .get<BotDetail[]>('/bot')
      .then((response) => {
        if (mounted) setAllBots(Array.isArray(response.data) ? response.data : []);
      })
      .catch(() => {
        // the page still works for a bot opened by id
      })
      .finally(() => {
        if (mounted) setBotsLoaded(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const loadHistory = async (offset: number) => {
    setLoadingMore(true);
    try {
      const { data } = await api.get<Trade[]>('/trading/trade-history', {
        params: { limit: PAGE_SIZE, offset }
      });
      setHistory((prev) => {
        const base = offset === 0 ? [] : prev;
        const seen = new Set(base.map((t) => t.id));
        return [...base, ...data.filter((t) => !seen.has(t.id))];
      });
      setHasMore(data.length === PAGE_SIZE);
    } catch {
      toast.error('Failed to load trade history.');
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    loadHistory(0);
  }, []);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      setLoading(true);
      setNotFound(false);

      const results = await Promise.allSettled([
        api.get<BotDetail>(`/bot/${botId}`),
        api.get<Trade[]>('/trading/trade-history', { params: { limit: 200, botId } }),
        api.get<ActivityItem[]>(`/bot/${botId}/activity`)
      ]);

      if (!mounted) return;

      const botResult = results[0];
      if (botResult.status === 'fulfilled') {
        setBot(botResult.value.data);
      } else if (botResult.reason?.response?.status === 404) {
        setNotFound(true);
      } else {
        toast.error(botResult.reason?.response?.data?.message || 'Failed to load bot.');
      }

      const tradesResult = results[1];
      if (tradesResult.status === 'fulfilled') {
        setTrades(Array.isArray(tradesResult.value.data) ? tradesResult.value.data : []);
      } else {
        toast.error(tradesResult.reason?.response?.data?.message || 'Failed to load trade history.');
      }

      const activityResult = results[2];
      if (activityResult.status === 'fulfilled') {
        setActivity(Array.isArray(activityResult.value.data) ? activityResult.value.data : []);
      } else {
        setActivity([]);
      }

      setLoading(false);
    };

    if (botId) {
      load();
    } else {
      setLoading(false);
    }

    return () => {
      mounted = false;
    };
  }, [botId]);

  const botTrades = useMemo(
    () => trades.filter((t) => String(t.botId) === botId),
    [trades, botId]
  );

  const openCount = botTrades.filter((t) =>
    ['open', 'filled', 'partiallyfilled', 'protectionpending'].includes(t.status.toLowerCase())
  ).length;

  const closedTrades = botTrades.filter(
    (t) => t.status.toLowerCase() === 'closed' && t.profitLoss !== null && t.profitLoss !== undefined
  );
  const winningTrades = closedTrades.filter((t) => Number(t.profitLoss) > 0);
  const losingTrades = closedTrades.filter((t) => Number(t.profitLoss) < 0);
  const netPnl = closedTrades.reduce((sum, t) => sum + Number(t.profitLoss ?? 0), 0);
  const winRate = closedTrades.length > 0 ? (winningTrades.length / closedTrades.length) * 100 : 0;
  const avgPnl = closedTrades.length > 0 ? netPnl / closedTrades.length : 0;

  const statCardStyle: React.CSSProperties = {
    background: '#14141e',
    border: '1px solid #2a2a3a',
    borderRadius: '12px',
    padding: '16px'
  };

  if (!botId) {
    if (botsLoaded && allBots.length > 0) {
      const target = allBots.find((b) => b.isEnabled && b.isRunning) ?? allBots[0];
      return <Navigate to={`/analytics/${target.id}`} replace />;
    }

    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: '#0a0a0f' }}>
        <Sidebar />
        <main className="main-content" style={{ color: '#9ca3af' }}>
          {!botsLoaded ? (
            <p>Loading...</p>
          ) : (
            <>
              <h1 style={{ fontSize: '24px', fontWeight: 700, color: '#ffffff', marginBottom: '8px' }}>
                Analytics
              </h1>
              <p style={{ marginBottom: '12px' }}>You have no bots yet, so there is nothing to analyze.</p>
              <Link to="/create-bot" style={{ color: '#00d4ff' }}>Create your first bot</Link>
            </>
          )}
        </main>
      </div>
    );
  }

  if (notFound) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: '#0a0a0f' }}>
        <Sidebar />
        <main className="main-content" style={{ color: '#9ca3af' }}>
          <p>Bot not found, or it doesn't belong to your account.</p>
          <Link to="/" style={{ color: '#00d4ff' }}>Back to Dashboard</Link>
        </main>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#0a0a0f' }}>
      <Sidebar />

      <main className="main-content">
        <div style={{ marginBottom: '20px' }}>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: '#ffffff', marginBottom: '4px' }}>
            {loading ? 'Loading...' : bot?.name ?? 'Analytics'}
          </h1>
          {bot && (
            <p style={{ color: '#9ca3af' }}>
              {bot.strategy} · {bot.timeframe} · {bot.brokerName ?? 'No broker'}
              {' · '}{bot.useFutures ? 'Futures' : 'Spot'}
              {' · '}{!bot.isEnabled ? 'Disabled' : bot.isRunning ? 'Running' : 'Stopped'}
            </p>
          )}
          {allBots.length > 1 && (
            <select
              value={botId}
              onChange={(e) => navigate(`/analytics/${e.target.value}`)}
              aria-label="Switch bot"
              style={{
                marginTop: '12px',
                padding: '8px 12px',
                background: '#14141e',
                color: '#ffffff',
                border: '1px solid #2a2a3a',
                borderRadius: '8px',
                width: '100%',
                maxWidth: '300px'
              }}
            >
              {allBots.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div
          style={{
            background: 'rgba(0, 212, 255, 0.08)',
            border: '1px solid rgba(0, 212, 255, 0.3)',
            borderRadius: '8px',
            padding: '10px 14px',
            color: '#9ca3af',
            fontSize: '13px',
            marginBottom: '20px'
          }}
        >
          Stats and chart cover only trades opened by this bot. Trade history lists all your trades.
        </div>

        {loading ? (
          <p style={{ color: '#9ca3af' }}>Loading analytics...</p>
        ) : (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                gap: '14px',
                marginBottom: '20px'
              }}
            >
              <div style={statCardStyle}>
                <p style={{ color: '#9ca3af', fontSize: '13px', marginBottom: '4px' }}>Net P&L</p>
                <p style={{ color: netPnl >= 0 ? '#10b981' : '#ef4444', fontSize: '22px', fontWeight: 700 }}>
                  {netPnl >= 0 ? '+' : ''}${netPnl.toFixed(2)}
                </p>
              </div>
              <div style={statCardStyle}>
                <p style={{ color: '#9ca3af', fontSize: '13px', marginBottom: '4px' }}>Win Rate</p>
                <p style={{ color: '#ffffff', fontSize: '22px', fontWeight: 700 }}>
                  {closedTrades.length > 0 ? `${winRate.toFixed(1)}%` : 'N/A'}
                </p>
              </div>
              <div style={statCardStyle}>
                <p style={{ color: '#9ca3af', fontSize: '13px', marginBottom: '4px' }}>Total Trades</p>
                <p style={{ color: '#ffffff', fontSize: '22px', fontWeight: 700 }}>{botTrades.length}</p>
                <p style={{ color: '#6b7280', fontSize: '12px' }}>
                  {winningTrades.length}W / {losingTrades.length}L
                </p>
              </div>
              <div style={statCardStyle}>
                <p style={{ color: '#9ca3af', fontSize: '13px', marginBottom: '4px' }}>Avg P&L / Trade</p>
                <p style={{ color: avgPnl >= 0 ? '#10b981' : '#ef4444', fontSize: '22px', fontWeight: 700 }}>
                  {closedTrades.length > 0 ? `${avgPnl >= 0 ? '+' : ''}$${avgPnl.toFixed(2)}` : 'N/A'}
                </p>
              </div>
              <div style={statCardStyle}>
                <p style={{ color: '#9ca3af', fontSize: '13px', marginBottom: '4px' }}>Open Positions</p>
                <p style={{ color: '#ffffff', fontSize: '22px', fontWeight: 700 }}>{openCount}</p>
              </div>
            </div>

            <PerformanceChart trades={botTrades} />

            <div style={{ marginTop: '24px' }}>
              <h3 style={{ color: '#ffffff', fontWeight: 600, marginBottom: '10px' }}>All Trade History</h3>
              {history.length === 0 ? (
                <p style={{ color: '#6b7280' }}>{loadingMore ? 'Loading...' : 'No trades recorded yet.'}</p>
              ) : (
                <div style={{ background: '#14141e', border: '1px solid #2a2a3a', borderRadius: '12px', overflow: 'hidden' }}>
                  {history.map((t) => (
                    <div
                      key={t.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '12px 16px',
                        borderBottom: '1px solid #2a2a3a',
                        fontSize: '14px',
                        flexWrap: 'wrap',
                        gap: '8px'
                      }}
                    >
                      <span style={{ color: '#9ca3af' }}>
                        {new Date(t.entryTime).toLocaleDateString()} · {t.symbol} · {t.direction} · {t.status}
                      </span>
                      <span style={{ color: (t.profitLoss ?? 0) >= 0 ? '#10b981' : '#ef4444' }}>
                        {t.profitLoss !== null && t.profitLoss !== undefined
                          ? `${t.profitLoss >= 0 ? '+' : ''}$${Number(t.profitLoss).toFixed(2)}`
                          : t.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {hasMore && (
                <button
                  type="button"
                  onClick={() => loadHistory(history.length)}
                  disabled={loadingMore}
                  style={{ marginTop: '10px', padding: '8px 16px', background: '#14141e', color: '#00d4ff', border: '1px solid #2a2a3a', borderRadius: '8px' }}
                >
                  {loadingMore ? 'Loading...' : 'Load more'}
                </button>
              )}
            </div>

            <div style={{ marginTop: '24px' }}>
              <h3 style={{ color: '#ffffff', fontWeight: 600, marginBottom: '4px' }}>Bot activity</h3>
              <p style={{ color: '#6b7280', fontSize: '13px', marginBottom: '10px' }}>
                What the bot did on each cycle, including why it did not place an order.
              </p>
              {activity.length === 0 ? (
                <p style={{ color: '#6b7280' }}>No bot activity recorded yet.</p>
              ) : (
                <div style={{ background: '#14141e', border: '1px solid #2a2a3a', borderRadius: '12px', overflow: 'hidden' }}>
                  {activity.map((item, i) => (
                    <div key={`${item.createdAt}-${i}`} style={{ padding: '12px 16px', borderBottom: '1px solid #2a2a3a' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', flexWrap: 'wrap', gap: '8px' }}>
                        <span style={{ color: activityColor(item.action), fontWeight: 600 }}>
                          {ACTIVITY_LABELS[item.action] ?? item.action}
                        </span>
                        <span style={{ color: '#6b7280' }}>{parseUtcDate(item.createdAt).toLocaleString()}</span>
                      </div>
                      <div style={{ color: '#9ca3af', fontSize: '13px', marginTop: '4px' }}>
                        {item.details.replace(/\s*IdempotencyKey=\S+/i, '')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}  