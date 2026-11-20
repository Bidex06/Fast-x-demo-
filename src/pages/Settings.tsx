import { useEffect, useState } from 'react';
import Sidebar from '../components/common/Sidebar';
import { api } from '../services/api';
import { auth } from '../services/auth';
import toast from 'react-hot-toast';
import BrokerConnection from '../components/trading/BrokerConnection';
import KillSwitch from '../components/trading/KillSwitch';

interface RiskSetting {
  riskLevel: string;
  riskPerTrade: number;
  maxOpenTrades: number;
  dailyLossLimit: number;
  maxDrawdown: number;
  leverage: number;
}

export default function Settings() {
  const [user, setUser] = useState<any>(null);
  const [autoTradeEnabled, setAutoTradeEnabled] = useState(false);
  const [loading, setLoading] = useState(false);

  const [risk, setRisk] = useState<RiskSetting | null>(null);
  const [savingRisk, setSavingRisk] = useState(false);
  
  // Telegram State
  const [chatId, setChatId] = useState('');
  const [telegramUsername, setTelegramUsername] = useState('');
  const [linking, setLinking] = useState(false);
  const [linked, setLinked] = useState<{ chatId: number; username: string | null } | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem('user');
    if (stored) {
      const userData = JSON.parse(stored);
      setUser(userData);
      setAutoTradeEnabled(userData.isAutoTradeEnabled || false);
      if (userData.telegramChatId) {
        setLinked({ chatId: userData.telegramChatId, username: userData.telegramUsername });
      }
    }

    const loadRisk = async () => {
      try {
        const res = await api.get('/user/risk-settings');
        setRisk(res.data);
      } catch {
        toast.error('Failed to load risk settings.');
      }
    };
    loadRisk();
  }, []);

  const handleLogout = async () => {
    await auth.logout(localStorage.getItem('refreshToken'));
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    window.location.href = '/login';
  };

  const handleToggleAutoTrade = async () => {
    const newValue = !autoTradeEnabled;
    setLoading(true);
    try {
      const response = await api.put('/user/auto-trade', { isAutoTradeEnabled: newValue });
      if (response.data.success) {
        setAutoTradeEnabled(newValue);
        toast.success(`Auto-trade ${newValue ? 'enabled' : 'disabled'}`);
        const stored = localStorage.getItem('user');
        if (stored) {
          const userData = JSON.parse(stored);
          userData.isAutoTradeEnabled = newValue;
          localStorage.setItem('user', JSON.stringify(userData));
        }
      } else {
        toast.error(response.data.message || 'Failed to update auto-trade setting');
      }
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to update auto-trade setting');
    } finally {
      setLoading(false);
    }
  };

  const handleSetRisk = async (level: string) => {
    setSavingRisk(true);
    try {
      const res = await api.put('/user/risk-settings', { riskLevel: level });
      setRisk(res.data);
      toast.success(`Risk level updated to ${level}`);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to update risk level.');
    } finally {
      setSavingRisk(false);
    }
  };

  const handleConnectTelegram = async () => {
    const trimmedId = chatId.trim();
    if (!trimmedId) { toast.error('Enter your Telegram Chat ID.'); return; }
    if (!/^\d+$/.test(trimmedId)) { toast.error('Chat ID must contain only digits.'); return; }

    setLinking(true);
    try {
      await api.put('/user/telegram', { chatId: Number(trimmedId), username: telegramUsername.trim() || null });
      setLinked({ chatId: Number(trimmedId), username: telegramUsername.trim() || null });
      toast.success('Telegram connected!');
      setChatId(''); setTelegramUsername('');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to connect Telegram.');
    } finally {
      setLinking(false);
    }
  };

  const handleDisconnectTelegram = async () => {
    if (!window.confirm('Disconnect Telegram from this account?')) return;
    try {
      await api.delete('/user/telegram');
      setLinked(null);
      toast.success('Telegram disconnected.');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to disconnect Telegram.');
    }
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#0a0a0f' }}>
      <Sidebar />
      <main className="main-content">
        <h1 style={{ fontSize: '24px', fontWeight: '700', color: '#ffffff', marginBottom: '24px' }}>Settings</h1>

        <KillSwitch />

        {/* Account Card */}
        <div style={{ background: '#14141e', border: '1px solid #2a2a3a', borderRadius: '12px', padding: '20px', marginBottom: '24px' }}>
          <h2 style={{ color: '#ffffff', marginBottom: '16px', fontSize: '18px' }}>Account</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ color: '#9ca3af' }}>Name</span>
              <span style={{ color: '#ffffff' }}>{user?.firstName || 'N/A'} {user?.lastName || ''}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ color: '#9ca3af' }}>Email</span>
              <span style={{ color: '#ffffff' }}>{user?.email || 'N/A'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ color: '#9ca3af' }}>Subscription</span>
              <span style={{ color: user?.isSubscriptionActive ? '#00d4aa' : '#ef4444' }}>
                {user?.isSubscriptionActive ? (user?.isTrial ? 'Trial' : 'Premium') : 'Expired'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ color: '#9ca3af' }}>Subscription Ends</span>
              <span style={{ color: '#ffffff' }}>{user?.subscriptionEnd ? new Date(user.subscriptionEnd).toLocaleDateString() : 'N/A'}</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #2a2a3a', paddingTop: '16px', marginTop: '8px', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <span style={{ color: '#ffffff', fontSize: '16px', fontWeight: '500' }}>Auto-Trade Mode</span>
                <p style={{ color: '#9ca3af', fontSize: '12px', margin: '4px 0 0 0' }}>Bot automatically executes trades based on signals</p>
              </div>
              <label style={{ position: 'relative', display: 'inline-block', width: '50px', height: '28px', cursor: 'pointer' }}>
                <input type="checkbox" checked={autoTradeEnabled} onChange={handleToggleAutoTrade} disabled={loading} style={{ opacity: 0, width: 0, height: 0 }} />
                <span style={{ position: 'absolute', inset: 0, background: autoTradeEnabled ? '#00d4aa' : '#2a2a3a', borderRadius: '34px', transition: '0.3s', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.6 : 1 }}>
                  <span style={{ position: 'absolute', height: '22px', width: '22px', left: autoTradeEnabled ? '24px' : '3px', bottom: '3px', background: '#ffffff', borderRadius: '50%', transition: '0.3s' }} />
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* Risk Level Card */}
        <div style={{ background: '#14141e', border: '1px solid #2a2a3a', borderRadius: '12px', padding: '20px', marginBottom: '24px' }}>
          <h2 style={{ color: '#ffffff', marginBottom: '8px', fontSize: '18px' }}>Risk Level</h2>
          <p style={{ color: '#9ca3af', fontSize: '13px', marginBottom: '16px' }}>
            Choose how much the bot is allowed to risk per trade. Higher risk means higher potential profits and losses.
          </p>

          {risk ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '12px' }}>
              {['Conservative', 'Balanced', 'Aggressive'].map((level) => (
                <button
                  key={level}
                  onClick={() => handleSetRisk(level)}
                  disabled={savingRisk}
                  style={{
                    padding: '16px',
                    borderRadius: '8px',
                    border: risk.riskLevel === level ? '1px solid #00d4ff' : '1px solid #2a2a3a',
                    background: risk.riskLevel === level ? 'rgba(0, 212, 255, 0.1)' : '#0a0a0f',
                    color: risk.riskLevel === level ? '#00d4ff' : '#ffffff',
                    textAlign: 'left',
                    cursor: savingRisk ? 'not-allowed' : 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '15px', marginBottom: '6px' }}>{level}</div>
                  <div style={{ fontSize: '12px', color: risk.riskLevel === level ? '#00d4ff' : '#9ca3af' }}>
                    Risk: {level === 'Conservative' ? '0.5%' : level === 'Balanced' ? '1.0%' : '2.0%'}
                    <br />
                    Max Trades: {level === 'Conservative' ? '2' : level === 'Balanced' ? '5' : '10'}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p style={{ color: '#9ca3af' }}>Loading risk settings...</p>
          )}
        </div>

        {/* Telegram Card */}
        <div style={{ background: '#14141e', border: '1px solid #2a2a3a', borderRadius: '12px', padding: '20px', marginBottom: '24px' }}>
          <h2 style={{ color: '#ffffff', marginBottom: '8px', fontSize: '18px' }}>Telegram</h2>
          <p style={{ color: '#9ca3af', fontSize: '13px', marginBottom: '16px' }}>Link Telegram to receive alerts and query balances.</p>

          {linked ? (
            <div style={{ padding: '14px 16px', background: 'rgba(0, 212, 170, 0.08)', border: '1px solid rgba(0, 212, 170, 0.3)', borderRadius: '10px' }}>
              <div style={{ color: '#00d4aa', fontWeight: 600, fontSize: '14px', marginBottom: '6px' }}>✅ Telegram connected</div>
              <p style={{ color: '#9ca3af', fontSize: '13px', margin: '0 0 10px 0' }}>Chat ID: <code style={{ color: '#ffffff' }}>{linked.chatId}</code> {linked.username && `· @${linked.username}`}</p>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={handleDisconnectTelegram} style={{ padding: '8px 14px', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>Disconnect</button>
              </div>
            </div>
          ) : (
            <>
              <div style={{ padding: '12px 14px', background: '#0a0a0f', border: '1px dashed #2a2a3a', borderRadius: '8px', marginBottom: '16px', fontSize: '13px', color: '#9ca3af' }}>
                <strong style={{ color: '#ffffff' }}>How to find your Chat ID:</strong><br />
                1. Open the Fast X bot in Telegram<br />
                2. Send <code style={{ color: '#00d4ff' }}>/start</code><br />
                3. Copy the Chat ID it replies with
              </div>
              
              {/* Added flexWrap: 'wrap' so it stacks on mobile */}
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: '200px' }}>
                  <label style={{ display: 'block', color: '#9ca3af', fontSize: '14px', marginBottom: '4px' }}>Telegram Chat ID *</label>
                  <input type="text" value={chatId} onChange={(e) => setChatId(e.target.value.replace(/[^\d]/g, ''))} placeholder="e.g. 123456789" style={{ width: '100%', padding: '10px 14px', background: '#0a0a0f', border: '1px solid #2a2a3a', borderRadius: '8px', color: '#ffffff', outline: 'none', boxSizing: 'border-box' }} />
                </div>
                <div style={{ flex: 1, minWidth: '200px' }}>
                  <label style={{ display: 'block', color: '#9ca3af', fontSize: '14px', marginBottom: '4px' }}>Username (Optional)</label>
                  <input type="text" value={telegramUsername} onChange={(e) => setTelegramUsername(e.target.value.replace(/^@/, ''))} placeholder="e.g. johndoe" style={{ width: '100%', padding: '10px 14px', background: '#0a0a0f', border: '1px solid #2a2a3a', borderRadius: '8px', color: '#ffffff', outline: 'none', boxSizing: 'border-box' }} />
                </div>
                <button onClick={handleConnectTelegram} disabled={linking || !chatId.trim()} style={{ padding: '10px 20px', background: '#00d4ff', color: '#0a0a0f', fontWeight: 600, border: 'none', borderRadius: '8px', fontSize: '14px', cursor: linking || !chatId.trim() ? 'not-allowed' : 'pointer', opacity: linking || !chatId.trim() ? 0.6 : 1, height: '41px', width: '100%', maxWidth: '200px' }}>
                  {linking ? 'Connecting…' : 'Connect'}
                </button>
              </div>
            </>
          )}
        </div>

        <div style={{ marginBottom: '24px' }}>
          <BrokerConnection />
        </div>

        <div style={{ background: '#14141e', border: '1px solid #2a2a3a', borderRadius: '12px', padding: '20px' }}>
          <h2 style={{ color: '#ffffff', marginBottom: '16px', fontSize: '18px' }}>Session</h2>
          <button onClick={handleLogout} style={{ padding: '10px 24px', background: '#ff4757', color: '#ffffff', border: 'none', borderRadius: '8px', fontSize: '16px', fontWeight: '600', cursor: 'pointer', width: '100%', maxWidth: '200px' }}>Logout</button>
        </div>
      </main>
    </div>
  );
} 