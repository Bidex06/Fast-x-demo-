import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../services/api';
import { useSignalR } from '../../hooks/useSignalR';

interface PortfolioBalance {
  spotUsdt: number;
  spotUsdc: number;
  spotTotalUsd: number;
  futuresUsdt: number;
  totalUsd: number;
  sharedWallet?: boolean;
  accountEquity?: number | null;
  balanceError?: string | null;
}

const EMPTY: PortfolioBalance = {
  spotUsdt: 0,
  spotUsdc: 0,
  spotTotalUsd: 0,
  futuresUsdt: 0,
  totalUsd: 0,
};

export default function BalanceDisplay() {
  const [portfolio, setPortfolio] = useState<PortfolioBalance>(EMPTY);
  const [loading, setLoading] = useState(true);
  const { connection, isConnected } = useSignalR();

  const fetchBalance = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get('/trading/balance', {
        params: { currency: 'USDT', useFutures: false },
      });

      const d = response.data ?? {};
      setPortfolio({
        spotUsdt: Number(d.spotUsdt ?? d.balance ?? 0),
        spotUsdc: Number(d.spotUsdc ?? 0),
        spotTotalUsd: Number(d.spotTotalUsd ?? d.balance ?? 0),
        futuresUsdt: Number(d.futuresUsdt ?? 0),
        totalUsd: Number(d.totalUsd ?? d.balance ?? 0),
        sharedWallet: Boolean(d.sharedWallet),
        accountEquity: d.accountEquity ?? null,
        balanceError: d.balanceError ?? null,
      });
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to fetch balance');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBalance();
  }, [fetchBalance]);

  useEffect(() => {
    if (!connection || !isConnected) return;

    const handleBalanceUpdated = (payload: any) => {
      if (payload && typeof payload.totalUsd === 'number') {
        setPortfolio({
          spotUsdt: Number(payload.spotUsdt ?? 0),
          spotUsdc: Number(payload.spotUsdc ?? 0),
          spotTotalUsd: Number(payload.spotTotalUsd ?? 0),
          futuresUsdt: Number(payload.futuresUsdt ?? 0),
          totalUsd: Number(payload.totalUsd ?? 0),
        });
      } else {
        // Older SignalR payload only sent { balance, currency, useFutures }
        fetchBalance();
      }
    };

    connection.on('BalanceUpdated', handleBalanceUpdated);
    return () => {
      connection.off('BalanceUpdated', handleBalanceUpdated);
    };
  }, [connection, isConnected, fetchBalance]);

  const fmt = (n: number) =>
    `$${Number(n || 0).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  return (
    <div
      style={{
        background: '#14141e',
        border: '1px solid #2a2a3a',
        borderRadius: '12px',
        padding: '20px',
        maxWidth: '420px',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '8px',
        }}
      >
        <p style={{ color: '#9ca3af', fontSize: '14px', margin: 0 }}>
          Portfolio Balance {isConnected ? '🟢' : '🔴'}
        </p>
        <button
          onClick={fetchBalance}
          style={{
            background: 'transparent',
            border: 'none',
            color: '#00d4ff',
            cursor: 'pointer',
            fontSize: '14px',
          }}
        >
          ⟳
        </button>
      </div>

      <h2 style={{ color: '#ffffff', fontSize: '30px', fontWeight: 700, margin: '0 0 14px' }}>
        {loading ? '...' : fmt(portfolio.totalUsd)}
      </h2>

      {portfolio.balanceError && (
        <p style={{ color: '#f59e0b', fontSize: '12px', margin: '-8px 0 12px' }}>{portfolio.balanceError}</p>
      )}

      {portfolio.accountEquity != null && (
        <p style={{ color: '#6b7280', fontSize: '12px', margin: '-8px 0 12px' }}>
          Includes Bybit total equity across all coins. Spot below shows USDT and USDC only.
        </p>
      )}

      <div style={{ borderTop: '1px solid #2a2a3a', paddingTop: '12px', display: 'grid', gap: '10px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ color: '#e0e0e0', fontSize: '14px', fontWeight: 600 }}>Spot</div>
            <div style={{ color: '#6b7280', fontSize: '12px', marginTop: '2px' }}>
              USDT {fmt(portfolio.spotUsdt)} · USDC {fmt(portfolio.spotUsdc)}
            </div>
          </div>
          <div style={{ color: '#00d4aa', fontWeight: 700 }}>
            {loading ? '...' : fmt(portfolio.spotTotalUsd)}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ color: '#e0e0e0', fontSize: '14px', fontWeight: 600 }}>Futures</div>
            <div style={{ color: '#6b7280', fontSize: '12px', marginTop: '2px' }}>
              {portfolio.sharedWallet ? 'Same Bybit Unified wallet as Spot' : 'USDⓈ-M USDT'}
            </div>
          </div>
          <div style={{ color: '#00d4ff', fontWeight: 700 }}>
            {loading ? '...' : portfolio.sharedWallet ? 'Shared' : fmt(portfolio.futuresUsdt)}
          </div>
        </div>
      </div>
    </div>
  );
}    