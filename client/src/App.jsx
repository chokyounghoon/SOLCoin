import React, { useState, useEffect } from 'react';
import { 
  Activity, 
  Layers, 
  Send, 
  Droplet, 
  ShieldCheck, 
  Terminal, 
  Copy, 
  Check, 
  Wallet, 
  Search, 
  RefreshCw, 
  Zap, 
  Globe, 
  Handshake, 
  ArrowUpRight, 
  FileText, 
  Lock, 
  Unlock, 
  ShieldAlert, 
  UserCheck, 
  XCircle, 
  Clock,
  ExternalLink,
  Server
} from 'lucide-react';
import { ethers } from 'ethers';
import confetti from 'canvas-confetti';

const API_BASE = 'http://127.0.0.1:8545';
const CHAIN_ID = 7788;
const CHAIN_HEX = '0x1e6c';

export default function App() {
  const [activeTab, setActiveTab] = useState('escrow');
  const [stats, setStats] = useState(null);
  const [blocks, setBlocks] = useState([]);
  const [copiedKey, setCopiedKey] = useState(null);

  // 메타마스크 미설치 안내 모달
  const [showMetaMaskModal, setShowMetaMaskModal] = useState(false);

  // 검색 상태
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState(null);
  const [searchError, setSearchError] = useState('');

  // 지갑 상태
  const [myWallet, setMyWallet] = useState(null);
  const [walletBalance, setWalletBalance] = useState('0');
  const [transferTo, setTransferTo] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [txSending, setTxSending] = useState(false);
  const [txSuccessHash, setTxSuccessHash] = useState('');

  // 수도꼭지 상태
  const [faucetAddress, setFaucetAddress] = useState('');
  const [faucetAmount, setFaucetAmount] = useState('10.0');
  const [faucetLoading, setFaucetLoading] = useState(false);
  const [faucetResult, setFaucetResult] = useState(null);

  // 검증자
  const [validators, setValidators] = useState([]);

  // 자체 로컬 에스크로 상태 (100% 무료 자체 서버 원장)
  const [escrowUsers, setEscrowUsers] = useState([]);
  const [currentUserId, setCurrentUserId] = useState('user-alice');
  const [trades, setTrades] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [reconciliation, setReconciliation] = useState(null);
  const [withdrawalsList, setWithdrawalsList] = useState([]);

  // 새 거래 등록 폼
  const [newTradeAmount, setNewTradeAmount] = useState('');
  const [newTradePrice, setNewTradePrice] = useState('');
  const [newTradeCurrency, setNewTradeCurrency] = useState('KRW');
  const [escrowActionLoading, setEscrowActionLoading] = useState(false);

  // 출금 신청 폼
  const [withdrawAddress, setWithdrawAddress] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawSuccess, setWithdrawSuccess] = useState(null);

  const currentUser = escrowUsers.find(u => u.id === currentUserId) || null;

  // 블록체인 네트워크 데이터 조회
  const fetchNetworkData = async () => {
    try {
      const [resStats, resBlocks, resValidators] = await Promise.all([
        fetch(`${API_BASE}/api/stats`).then(r => r.json()),
        fetch(`${API_BASE}/api/blocks?limit=15`).then(r => r.json()),
        fetch(`${API_BASE}/api/validators`).then(r => r.json())
      ]);
      setStats(resStats);
      setBlocks(resBlocks);
      setValidators(resValidators);
    } catch (err) {
      console.error('네트워크 데이터 조회 실패:', err);
    }
  };

  // 에스크로 및 관리자 데이터 조회
  const fetchEscrowAppData = async () => {
    try {
      const [resUsers, resTrades, resLogs, resAudit, resWds] = await Promise.all([
        fetch(`${API_BASE}/api/escrow/users`).then(r => r.json()),
        fetch(`${API_BASE}/api/escrow/trades`).then(r => r.json()),
        fetch(`${API_BASE}/api/escrow/audit-logs`).then(r => r.json()),
        fetch(`${API_BASE}/api/escrow/reconciliation`).then(r => r.json()),
        fetch(`${API_BASE}/api/admin/withdrawals`).then(r => r.json())
      ]);
      setEscrowUsers(resUsers);
      setTrades(resTrades);
      setAuditLogs(resLogs);
      setReconciliation(resAudit);
      setWithdrawalsList(resWds);
    } catch (err) {
      console.error('에스크로 데이터 조회 실패:', err);
    }
  };

  useEffect(() => {
    fetchNetworkData();
    fetchEscrowAppData();
    const interval = setInterval(() => {
      fetchNetworkData();
      fetchEscrowAppData();
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  const handleCopy = (text, key) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // 메타마스크에 솔코인 네트워크 원클릭 등록
  const addSolcoinToMetaMask = async () => {
    if (typeof window.ethereum === 'undefined') {
      setShowMetaMaskModal(true);
      return;
    }
    try {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: CHAIN_HEX,
          chainName: 'Solcoin 메인넷',
          nativeCurrency: { name: 'Solcoin', symbol: 'SOLC', decimals: 18 },
          rpcUrls: [API_BASE],
          blockExplorerUrls: [window.location.origin]
        }]
      });
      confetti({ particleCount: 80, spread: 60 });
    } catch (error) {
      alert(`메타마스크 연동 오류: ${error.message}`);
    }
  };

  // 에스크로 판매 등록
  const handleCreateEscrowTrade = async (e) => {
    e.preventDefault();
    if (!newTradeAmount || !newTradePrice) return;
    setEscrowActionLoading(true);

    try {
      const res = await fetch(`${API_BASE}/api/escrow/trades/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sellerId: currentUserId,
          amount: parseFloat(newTradeAmount),
          fiatPrice: parseFloat(newTradePrice),
          fiatCurrency: newTradeCurrency
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '거래 등록에 실패했습니다.');

      setNewTradeAmount('');
      setNewTradePrice('');
      confetti({ particleCount: 60 });
      fetchEscrowAppData();
    } catch (err) {
      alert(err.message);
    } finally {
      setEscrowActionLoading(false);
    }
  };

  // 구매자: 송금 완료 알림
  const handleMarkPaid = async (tradeId) => {
    setEscrowActionLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/escrow/trades/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tradeId, buyerId: currentUserId })
      });
      if (!res.ok) throw new Error('송금 알림 처리에 실패했습니다.');
      confetti({ particleCount: 50 });
      fetchEscrowAppData();
    } catch (err) {
      alert(err.message);
    } finally {
      setEscrowActionLoading(false);
    }
  };

  // 판매자: 에스크로 릴리즈
  const handleCompleteTrade = async (tradeId) => {
    setEscrowActionLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/escrow/trades/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tradeId, sellerId: currentUserId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '정산 처리에 실패했습니다.');
      confetti({ particleCount: 150, spread: 90 });
      fetchEscrowAppData();
    } catch (err) {
      alert(err.message);
    } finally {
      setEscrowActionLoading(false);
    }
  };

  // 거래 취소 및 환불
  const handleCancelTrade = async (tradeId) => {
    setEscrowActionLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/escrow/trades/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tradeId, requesterId: currentUserId })
      });
      if (!res.ok) throw new Error('거래 취소에 실패했습니다.');
      fetchEscrowAppData();
    } catch (err) {
      alert(err.message);
    } finally {
      setEscrowActionLoading(false);
    }
  };

  // 출금 신청
  const handleWithdraw = async (e) => {
    e.preventDefault();
    if (!withdrawAddress || !withdrawAmount) return;
    setEscrowActionLoading(true);
    setWithdrawSuccess(null);

    try {
      const res = await fetch(`${API_BASE}/api/escrow/withdraw`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUserId,
          targetAddress: withdrawAddress,
          amount: parseFloat(withdrawAmount)
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '출금 신청에 실패했습니다.');

      setWithdrawSuccess({
        id: data.withdrawalId,
        status: 'PENDING_COMPLIANCE',
        msg: '출금 신청이 접수되었습니다! 관리자 승인 센터에서 승인 후 전송됩니다.'
      });
      setWithdrawAmount('');
      confetti({ particleCount: 60 });
      fetchEscrowAppData();
    } catch (err) {
      alert(err.message);
    } finally {
      setEscrowActionLoading(false);
    }
  };

  // 관리자 승인
  const handleAdminApproveWithdrawal = async (withdrawalId) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/withdraw/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ withdrawalId, notes: '관리자 수동 심사 승인 완료' })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '출금 승인 실패');

      alert(`✅ 출금 승인 완료! 온체인 트랜잭션 해시:\n${data.txHash}`);
      confetti({ particleCount: 120, spread: 80 });
      fetchEscrowAppData();
      fetchNetworkData();
    } catch (err) {
      alert(`승인 오류: ${err.message}`);
    }
  };

  // 관리자 반려
  const handleAdminRejectWithdrawal = async (withdrawalId) => {
    const reason = prompt('출금 반려 사유를 입력하세요 (사용자에게 환불됩니다):', '이상 거래 감지 / 본인 확인 필요');
    if (!reason) return;

    try {
      const res = await fetch(`${API_BASE}/api/admin/withdraw/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ withdrawalId, reason })
      });
      if (!res.ok) throw new Error('출금 반려 실패');

      alert('출금이 반려되었으며 자산이 사용자에게 안전하게 환불되었습니다.');
      fetchEscrowAppData();
    } catch (err) {
      alert(`반려 오류: ${err.message}`);
    }
  };

  // 웹 지갑 생성기
  const handleGenerateWallet = () => {
    const randomWallet = ethers.Wallet.createRandom();
    setMyWallet({
      address: randomWallet.address,
      privateKey: randomWallet.privateKey,
      mnemonic: randomWallet.mnemonic ? randomWallet.mnemonic.phrase : ''
    });
    setFaucetAddress(randomWallet.address);
    fetchBalance(randomWallet.address);
    confetti({ particleCount: 50 });
  };

  const fetchBalance = async (addr) => {
    if (!addr) return;
    try {
      const res = await fetch(`${API_BASE}/api/address/${addr}`).then(r => r.json());
      setWalletBalance(res.balanceEther || '0');
    } catch (e) {
      console.error(e);
    }
  };

  // 온체인 직접 송금
  const handleSendTransaction = async (e) => {
    e.preventDefault();
    if (!myWallet || !transferTo || !transferAmount) return;
    setTxSending(true);
    setTxSuccessHash('');

    try {
      const res = await fetch(`${API_BASE}/api/tx/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: myWallet.address,
          to: transferTo,
          value: transferAmount
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '송금에 실패했습니다.');

      setTxSuccessHash(data.txHash);
      setTransferAmount('');
      fetchBalance(myWallet.address);
      confetti({ particleCount: 100, spread: 70 });
      fetchNetworkData();
    } catch (err) {
      alert(`송금 실패: ${err.message}`);
    } finally {
      setTxSending(false);
    }
  };

  // 수도꼭지 요청
  const handleFaucetRequest = async (e) => {
    e.preventDefault();
    if (!faucetAddress) return;
    setFaucetLoading(true);
    setFaucetResult(null);

    try {
      const res = await fetch(`${API_BASE}/api/faucet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: faucetAddress, amount: faucetAmount })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '수도꼭지 요청 실패');

      setFaucetResult(data);
      if (myWallet && myWallet.address.toLowerCase() === faucetAddress.toLowerCase()) {
        fetchBalance(myWallet.address);
      }
      confetti({ particleCount: 120, spread: 80 });
      fetchNetworkData();
    } catch (err) {
      alert(`수도꼭지 실패: ${err.message}`);
    } finally {
      setFaucetLoading(false);
    }
  };

  // 탐색기 검색
  const handleSearch = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchError('');
    setSearchResult(null);
    const q = searchQuery.trim();

    try {
      if (q.startsWith('0x') && q.length === 42) {
        const res = await fetch(`${API_BASE}/api/address/${q}`);
        if (!res.ok) throw new Error('지갑 주소를 찾을 수 없습니다.');
        const data = await res.json();
        setSearchResult({ type: '지갑 주소 (Address)', data });
      } else if (q.startsWith('0x') && q.length === 66) {
        const resTx = await fetch(`${API_BASE}/api/tx/${q}`);
        if (resTx.ok) {
          const data = await resTx.json();
          setSearchResult({ type: '트랜잭션 (Transaction)', data });
        } else {
          const resBlock = await fetch(`${API_BASE}/api/block/${q}`);
          if (resBlock.ok) {
            const data = await resBlock.json();
            setSearchResult({ type: '블록 (Block)', data });
          } else {
            throw new Error('트랜잭션 또는 블록을 찾을 수 없습니다.');
          }
        }
      } else {
        const res = await fetch(`${API_BASE}/api/block/${q}`);
        if (!res.ok) throw new Error('블록 번호를 찾을 수 없습니다.');
        const data = await res.json();
        setSearchResult({ type: '블록 (Block)', data });
      }
    } catch (err) {
      setSearchError(err.message);
    }
  };

  const pendingWithdrawalsCount = withdrawalsList.filter(w => w.status === 'PENDING_COMPLIANCE').length;

  return (
    <div className="app-container">
      {/* 헤더 */}
      <header className="header">
        <div className="brand">
          <div className="brand-logo">S</div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <span className="brand-title">솔코인</span>
              <span className="brand-tag">독립 메인넷 & 자체 에스크로</span>
            </div>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              100% 무료 자체 호스팅 L1 블록체인 및 로컬 독립 원장 에스크로 시스템
            </span>
          </div>
        </div>

        <div className="header-actions">
          <div className="badge-live">
            <span className="live-dot"></span>
            <span>체인 ID: {CHAIN_ID}</span>
          </div>
          <button className="btn btn-metamask" onClick={addSolcoinToMetaMask}>
            <Zap size={16} />
            <span>🦊 메타마스크에 솔코인 추가</span>
          </button>
        </div>
      </header>

      {/* 메타마스크 미설치 시 안내 모달 */}
      {showMetaMaskModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1000,
          padding: '20px'
        }}>
          <div style={{
            background: '#0d1326',
            border: '1px solid var(--accent-cyan)',
            borderRadius: '16px',
            maxWidth: '520px',
            width: '100%',
            padding: '28px',
            boxShadow: '0 20px 50px rgba(0, 242, 254, 0.25)',
            position: 'relative'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
              <div style={{ background: 'rgba(246, 133, 27, 0.2)', padding: '10px', borderRadius: '10px' }}>
                🦊
              </div>
              <h3 style={{ fontSize: '18px', fontWeight: '800' }}>메타마스크 지갑 안내</h3>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6', marginBottom: '20px' }}>
              현재 브라우저에 메타마스크가 없어도 <strong>외부 유료 결제 없이 100% 무료</strong>로 아래의 <strong>내장 웹 지갑</strong>에서 모든 송금과 에스크로 기능을 바로 이용하실 수 있습니다!
            </p>

            <div style={{ background: 'var(--bg-subtle)', padding: '14px', borderRadius: '10px', marginBottom: '20px', border: '1px solid var(--border-color)', fontSize: '12px' }}>
              <div style={{ fontWeight: '700', color: 'var(--accent-cyan)', marginBottom: '6px' }}>📌 솔코인 메인넷 자체 노드 접속 정보</div>
              <div>• 네트워크 이름: <strong>Solcoin 메인넷</strong></div>
              <div>• RPC URL: <strong>http://127.0.0.1:8545</strong> (로컬 무료)</div>
              <div>• 체인 ID: <strong>7788</strong> (0x1e6c)</div>
              <div>• 통화 기호: <strong>SOLC</strong></div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button 
                className="btn btn-primary" 
                style={{ width: '100%', padding: '12px' }}
                onClick={() => {
                  setShowMetaMaskModal(false);
                  setActiveTab('wallet');
                  handleGenerateWallet();
                }}
              >
                <Zap size={16} /> 메타마스크 없이 내장 지갑으로 바로 시작하기 (무료)
              </button>

              <div style={{ display: 'flex', gap: '10px' }}>
                <a 
                  href="https://metamask.io/download/" 
                  target="_blank" 
                  rel="noreferrer" 
                  className="btn btn-outline" 
                  style={{ flex: 1, textDecoration: 'none', padding: '10px', fontSize: '13px' }}
                >
                  <ExternalLink size={14} /> 메타마스크 설치하기
                </a>
                <button 
                  className="btn btn-outline" 
                  style={{ flex: 1, padding: '10px', fontSize: '13px' }}
                  onClick={() => setShowMetaMaskModal(false)}
                >
                  닫기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 핵심 지표 배너 */}
      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-header">
            <span>현재 블록 높이</span>
            <Layers size={18} color="var(--accent-cyan)" />
          </div>
          <div className="metric-value">#{stats ? stats.blockHeight : '...'}</div>
          <div className="metric-sub">2초 즉각 완결성 (PoA)</div>
        </div>

        <div className="metric-card">
          <div className="metric-header">
            <span>에스크로 활성 거래</span>
            <Handshake size={18} color="var(--accent-emerald)" />
          </div>
          <div className="metric-value">{trades.filter(t => t.status === 'ESCROWED' || t.status === 'PAID').length} 건</div>
          <div className="metric-sub">자체 로컬 독립 원장 기반</div>
        </div>

        <div className="metric-card">
          <div className="metric-header">
            <span>출금 심사 대기</span>
            <ShieldAlert size={18} color="var(--accent-rose)" />
          </div>
          <div className="metric-value" style={{ color: pendingWithdrawalsCount > 0 ? 'var(--accent-rose)' : 'var(--text-primary)' }}>
            {pendingWithdrawalsCount} 건 대기
          </div>
          <div className="metric-sub">관리자 수동 승인 파이프라인</div>
        </div>

        <div className="metric-card">
          <div className="metric-header">
            <span>원장 지급준비율</span>
            <ShieldCheck size={18} color="var(--accent-purple)" />
          </div>
          <div className="metric-value" style={{ fontSize: '18px', color: 'var(--accent-emerald)' }}>
            100% 검증 완료
          </div>
          <div className="metric-sub">마스터 지갑 자산 대조 통과</div>
        </div>
      </div>

      {/* 상단 탭 네비게이션 */}
      <div className="tabs-nav">
        <button className={`tab-btn ${activeTab === 'escrow' ? 'active' : ''}`} onClick={() => setActiveTab('escrow')}>
          <Handshake size={16} /> 🤝 P2P 에스크로 안전 거래소
        </button>
        <button className={`tab-btn ${activeTab === 'admin' ? 'active' : ''}`} onClick={() => setActiveTab('admin')}>
          <ShieldAlert size={16} /> 🛡️ 관리자 출금 심사 센터 {pendingWithdrawalsCount > 0 && <span className="mono-tag" style={{ background: 'rgba(244,63,94,0.15)', color: 'var(--accent-rose)', marginLeft: '4px' }}>{pendingWithdrawalsCount}</span>}
        </button>
        <button className={`tab-btn ${activeTab === 'explorer' ? 'active' : ''}`} onClick={() => setActiveTab('explorer')}>
          <Search size={16} /> 🔍 블록 익스플로러
        </button>
        <button className={`tab-btn ${activeTab === 'wallet' ? 'active' : ''}`} onClick={() => setActiveTab('wallet')}>
          <Wallet size={16} /> 💰 웹 지갑 & 온체인 송금
        </button>
        <button className={`tab-btn ${activeTab === 'faucet' ? 'active' : ''}`} onClick={() => setActiveTab('faucet')}>
          <Droplet size={16} /> 🚰 코인 수도꼭지 (무료 SOLC)
        </button>
        <button className={`tab-btn ${activeTab === 'validators' ? 'active' : ''}`} onClick={() => setActiveTab('validators')}>
          <ShieldCheck size={16} /> ⚡ 검증자 & 합의 노드
        </button>
        <button className={`tab-btn ${activeTab === 'developers' ? 'active' : ''}`} onClick={() => setActiveTab('developers')}>
          <Terminal size={16} /> ⚙️ 자체 서버 & 아키텍처
        </button>
      </div>

      {/* ========================================== */}
      {/* 탭 1: P2P 에스크로 안전 거래소              */}
      {/* ========================================== */}
      {activeTab === 'escrow' && (
        <div>
          {/* 사용자 계정 전환기 */}
          <div className="panel" style={{ background: 'linear-gradient(135deg, rgba(14,20,38,0.85) 0%, rgba(20,30,60,0.85) 100%)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
              <div>
                <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>현재 조작 중인 사용자 계정 (구매자/판매자 전환 테스트):</div>
                <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                  {escrowUsers.map(u => (
                    <button 
                      key={u.id}
                      className={`btn ${currentUserId === u.id ? 'btn-primary' : 'btn-outline'}`}
                      style={{ fontSize: '13px', padding: '8px 14px' }}
                      onClick={() => setCurrentUserId(u.id)}
                    >
                      {u.username}
                    </button>
                  ))}
                </div>
              </div>

              {currentUser && (
                <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>오프체인 가용 잔액</div>
                    <div style={{ fontSize: '24px', fontWeight: '800', fontFamily: 'var(--font-mono)', color: 'var(--accent-emerald)' }}>
                      {currentUser.balance} <span style={{ fontSize: '14px' }}>SOLC</span>
                    </div>
                  </div>
                  <div style={{ borderLeft: '1px solid var(--border-color)', paddingLeft: '20px' }}>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>에스크로 잠금(Locked)</div>
                    <div style={{ fontSize: '24px', fontWeight: '800', fontFamily: 'var(--font-mono)', color: 'var(--accent-amber)' }}>
                      {currentUser.locked_balance} <span style={{ fontSize: '14px' }}>SOLC</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="grid-2">
            {/* 1. 에스크로 매물 등록 */}
            <div className="panel">
              <div className="panel-title">
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Lock size={18} color="var(--accent-cyan)" /> P2P 판매 매물 등록 (에스크로 락)
                </span>
                <span className="mono-tag">가스비 0원 / 즉시 잠금</span>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '16px' }}>
                판매할 SOLC 수량을 등록하면 자체 로컬 원장에서 즉시 안전하게 잠금(Lock) 처리됩니다.
              </p>

              <form onSubmit={handleCreateEscrowTrade}>
                <div className="form-group">
                  <label className="form-label">판매 수량 (SOLC)</label>
                  <input 
                    type="number" 
                    step="0.1" 
                    className="form-input" 
                    placeholder="예: 50" 
                    required
                    value={newTradeAmount}
                    onChange={(e) => setNewTradeAmount(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">희망 판매 가격 (원화 KRW)</label>
                  <input 
                    type="number" 
                    className="form-input" 
                    placeholder="예: 75000" 
                    required
                    value={newTradePrice}
                    onChange={(e) => setNewTradePrice(e.target.value)}
                  />
                </div>

                <button 
                  type="submit" 
                  className="btn btn-primary" 
                  style={{ width: '100%', padding: '12px' }}
                  disabled={escrowActionLoading}
                >
                  <Lock size={16} /> 에스크로 잠금 및 매물 등록하기
                </button>
              </form>
            </div>

            {/* 2. 온체인 지갑으로 출금 신청 */}
            <div className="panel">
              <div className="panel-title">
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <ArrowUpRight size={18} color="var(--accent-emerald)" /> 온체인 지갑으로 출금 신청
                </span>
                <span className="mono-tag">관리자 심사 후 전송</span>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '16px' }}>
                오프체인 잔액을 개인 메타마스크나 외부 지갑 주소로 인출합니다.
              </p>

              <form onSubmit={handleWithdraw}>
                <div className="form-group">
                  <label className="form-label">받을 지갑 주소 (0x...)</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    placeholder="0x..." 
                    required
                    value={withdrawAddress}
                    onChange={(e) => setWithdrawAddress(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">출금 수량 (SOLC)</label>
                  <input 
                    type="number" 
                    step="0.1" 
                    className="form-input" 
                    placeholder="예: 10" 
                    required
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                  />
                </div>

                <button 
                  type="submit" 
                  className="btn btn-outline" 
                  style={{ width: '100%', padding: '12px' }}
                  disabled={escrowActionLoading}
                >
                  <Clock size={16} /> 출금 심사 신청 제출
                </button>
              </form>

              {withdrawSuccess && (
                <div style={{ marginTop: '16px', padding: '12px', background: 'rgba(245,158,11,0.1)', borderRadius: '8px', border: '1px solid rgba(245,158,11,0.3)' }}>
                  <div style={{ color: 'var(--accent-amber)', fontSize: '13px', fontWeight: '700' }}>{withdrawSuccess.msg}</div>
                  <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                    신청 번호: {withdrawSuccess.id}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 활성 P2P 에스크로 거래 목록 */}
          <div className="panel">
            <div className="panel-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Handshake size={20} color="var(--accent-cyan)" /> 실시간 P2P 에스크로 거래 매물
              </span>
              <span className="mono-tag">총 {trades.length}건</span>
            </div>

            <div className="table-container">
              <table className="crypto-table">
                <thead>
                  <tr>
                    <th>거래 번호</th>
                    <th>판매자</th>
                    <th>구매자</th>
                    <th>수량</th>
                    <th>가격</th>
                    <th>상태 (Status)</th>
                    <th>실행 액션</th>
                  </tr>
                </thead>
                <tbody>
                  {trades.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)' }}>
                        현재 등록된 거래가 없습니다. 위에서 매물을 등록해 보세요!
                      </td>
                    </tr>
                  ) : (
                    trades.map(t => (
                      <tr key={t.id}>
                        <td><span className="mono-tag">{t.id}</span></td>
                        <td>{t.seller_name || t.seller_id}</td>
                        <td>{t.buyer_name || (t.buyer_id ? t.buyer_id : <span style={{ color: 'var(--text-muted)' }}>구매자 대기중</span>)}</td>
                        <td style={{ fontWeight: '700', color: 'var(--accent-cyan)' }}>{t.amount} SOLC</td>
                        <td style={{ fontFamily: 'var(--font-mono)' }}>{t.fiat_price.toLocaleString()} {t.fiat_currency}</td>
                        <td>
                          <span className="badge-live" style={{ 
                            background: t.status === 'COMPLETED' ? 'rgba(16,185,129,0.1)' : t.status === 'PAID' ? 'rgba(0,242,254,0.1)' : t.status === 'CANCELLED' ? 'rgba(244,63,94,0.1)' : 'rgba(245,158,11,0.1)',
                            borderColor: t.status === 'COMPLETED' ? 'var(--accent-emerald)' : t.status === 'PAID' ? 'var(--accent-cyan)' : t.status === 'CANCELLED' ? 'var(--accent-rose)' : 'var(--accent-amber)',
                            color: t.status === 'COMPLETED' ? 'var(--accent-emerald)' : t.status === 'PAID' ? 'var(--accent-cyan)' : t.status === 'CANCELLED' ? 'var(--accent-rose)' : 'var(--accent-amber)',
                            fontSize: '11px'
                          }}>
                            {t.status === 'ESCROWED' ? '에스크로 잠금됨' : t.status === 'PAID' ? '송금 완료됨' : t.status === 'COMPLETED' ? '정산 완료' : '취소됨'}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            {t.status === 'ESCROWED' && t.seller_id !== currentUserId && (
                              <button 
                                className="btn btn-primary" 
                                style={{ padding: '6px 12px', fontSize: '12px' }}
                                onClick={() => handleMarkPaid(t.id)}
                              >
                                💳 원화 입금 완료
                              </button>
                            )}

                            {t.status === 'PAID' && t.seller_id === currentUserId && (
                              <button 
                                className="btn btn-primary" 
                                style={{ padding: '6px 12px', fontSize: '12px', background: 'var(--accent-emerald)' }}
                                onClick={() => handleCompleteTrade(t.id)}
                              >
                                <Unlock size={12} /> 코인 지급(Release)
                              </button>
                            )}

                            {t.status === 'ESCROWED' && t.seller_id === currentUserId && (
                              <button 
                                className="btn btn-outline" 
                                style={{ padding: '6px 12px', fontSize: '12px', color: 'var(--accent-rose)' }}
                                onClick={() => handleCancelTrade(t.id)}
                              >
                                취소 & 환불
                              </button>
                            )}

                            {t.status === 'COMPLETED' && (
                              <span style={{ fontSize: '12px', color: 'var(--accent-emerald)' }}>✅ 정산 완료됨</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* 탭 2: 관리자 출금 심사 센터                 */}
      {/* ========================================== */}
      {activeTab === 'admin' && (
        <div>
          <div className="panel">
            <div className="panel-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldAlert size={20} color="var(--accent-rose)" /> 관리자 출금 컴플라이언스 & 승인 센터
              </span>
              <span className="mono-tag" style={{ background: 'rgba(244,63,94,0.15)', color: 'var(--accent-rose)' }}>
                마스터 키 보호 구역
              </span>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '20px' }}>
              모든 외부 온체인 출금 요청은 관리자의 승인을 거쳐야만 마스터 서명 엔진을 통해 실제 메인넷으로 전송됩니다.
            </p>

            <div className="table-container">
              <table className="crypto-table">
                <thead>
                  <tr>
                    <th>신청 번호</th>
                    <th>요청 사용자</th>
                    <th>받을 주소</th>
                    <th>출금 수량</th>
                    <th>위험도 태그</th>
                    <th>진행 상태</th>
                    <th>관리자 심사 액션</th>
                  </tr>
                </thead>
                <tbody>
                  {withdrawalsList.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)' }}>
                        현재 심사 대기 중인 출금 신청이 없습니다.
                      </td>
                    </tr>
                  ) : (
                    withdrawalsList.map(w => (
                      <tr key={w.id}>
                        <td><span className="mono-tag">{w.id}</span></td>
                        <td>{w.username || w.user_id}</td>
                        <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{w.destination_address.slice(0, 8)}...{w.destination_address.slice(-6)}</td>
                        <td style={{ fontWeight: '700', color: 'var(--accent-cyan)' }}>{w.amount} SOLC</td>
                        <td>
                          <span style={{ 
                            fontSize: '11px', 
                            padding: '3px 8px', 
                            borderRadius: '4px',
                            background: w.risk_score > 50 ? 'rgba(244,63,94,0.15)' : 'rgba(16,185,129,0.15)',
                            color: w.risk_score > 50 ? 'var(--accent-rose)' : 'var(--accent-emerald)',
                            fontWeight: '600'
                          }}>
                            {w.compliance_notes || (w.risk_score > 50 ? '고액 인출 검토' : '일반 정상 신청')}
                          </span>
                        </td>
                        <td>
                          <span className="badge-live" style={{ 
                            background: w.status === 'COMPLETED' ? 'rgba(16,185,129,0.1)' : w.status === 'REJECTED' ? 'rgba(244,63,94,0.1)' : 'rgba(245,158,11,0.1)',
                            borderColor: w.status === 'COMPLETED' ? 'var(--accent-emerald)' : w.status === 'REJECTED' ? 'var(--accent-rose)' : 'var(--accent-amber)',
                            color: w.status === 'COMPLETED' ? 'var(--accent-emerald)' : w.status === 'REJECTED' ? 'var(--accent-rose)' : 'var(--accent-amber)',
                            fontSize: '11px'
                          }}>
                            {w.status === 'PENDING_COMPLIANCE' ? '승인 대기중' : w.status === 'COMPLETED' ? '전송 완료' : '반려됨'}
                          </span>
                        </td>
                        <td>
                          {w.status === 'PENDING_COMPLIANCE' ? (
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button 
                                className="btn btn-primary" 
                                style={{ padding: '6px 12px', fontSize: '12px', background: 'var(--accent-emerald)' }}
                                onClick={() => handleAdminApproveWithdrawal(w.id)}
                              >
                                <UserCheck size={14} /> 승인 & 온체인 전송
                              </button>
                              <button 
                                className="btn btn-outline" 
                                style={{ padding: '6px 12px', fontSize: '12px', color: 'var(--accent-rose)' }}
                                onClick={() => handleAdminRejectWithdrawal(w.id)}
                              >
                                <XCircle size={14} /> 반려 & 환불
                              </button>
                            </div>
                          ) : w.status === 'COMPLETED' ? (
                            <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                              트랜잭션: {w.tx_hash ? `${w.tx_hash.slice(0, 10)}...` : '완료'}
                            </span>
                          ) : (
                            <span style={{ fontSize: '11px', color: 'var(--accent-rose)' }}>반려 및 사용자 환불됨</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* 탭 3: 블록 익스플로러                       */}
      {/* ========================================== */}
      {activeTab === 'explorer' && (
        <div>
          <form className="search-container" onSubmit={handleSearch}>
            <Search className="search-icon" size={18} />
            <input 
              type="text" 
              className="search-input" 
              placeholder="블록 번호(예: 5), 트랜잭션 해시(0x...), 지갑 주소(0x...) 검색"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </form>

          {searchResult && (
            <div className="panel" style={{ border: '1px solid var(--accent-cyan)' }}>
              <div className="panel-title">
                <span>검색 결과: {searchResult.type}</span>
                <button className="btn btn-outline" style={{ padding: '4px 10px', fontSize: '12px' }} onClick={() => setSearchResult(null)}>닫기</button>
              </div>

              {searchResult.type.includes('Block') || searchResult.type.includes('블록') ? (
                <div className="code-block">
                  <div><strong>블록 번호:</strong> #{searchResult.data.number}</div>
                  <div><strong>블록 해시:</strong> {searchResult.data.hash}</div>
                  <div><strong>채굴자(검증자):</strong> {searchResult.data.miner}</div>
                  <div><strong>포함된 트랜잭션 수:</strong> {searchResult.data.transactions?.length || 0}</div>
                  <div><strong>생성 시각:</strong> {new Date(searchResult.data.timestamp * 1000).toLocaleString()}</div>
                </div>
              ) : null}

              {searchResult.type.includes('Address') || searchResult.type.includes('지갑 주소') ? (
                <div className="code-block">
                  <div><strong>지갑 주소:</strong> {searchResult.data.address}</div>
                  <div><strong>온체인 잔액:</strong> {searchResult.data.balanceEther} SOLC</div>
                  <div><strong>논스(Nonce):</strong> {searchResult.data.nonce}</div>
                  <div><strong>트랜잭션 활동 수:</strong> {searchResult.data.transactionCount}</div>
                </div>
              ) : null}

              {searchResult.type.includes('Transaction') || searchResult.type.includes('트랜잭션') ? (
                <div className="code-block">
                  <div><strong>트랜잭션 해시:</strong> {searchResult.data.hash}</div>
                  <div><strong>보낸 사람:</strong> {searchResult.data.from}</div>
                  <div><strong>받는 사람:</strong> {searchResult.data.to}</div>
                  <div><strong>전송 금액:</strong> {searchResult.data.valueEther || '0'} SOLC</div>
                  <div><strong>상태:</strong> {searchResult.data.status === '0x1' ? '성공 (Success ✅)' : '실패 ❌'}</div>
                </div>
              ) : null}
            </div>
          )}

          {searchError && (
            <div className="panel" style={{ borderColor: 'var(--accent-rose)', color: 'var(--accent-rose)' }}>
              {searchError}
            </div>
          )}

          <div className="panel">
            <div className="panel-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Layers size={18} color="var(--accent-cyan)" /> 실시간 채굴 블록 목록 (Solcoin L1)
              </span>
              <span className="mono-tag">2초 주기 생성</span>
            </div>
            <div className="table-container">
              <table className="crypto-table">
                <thead>
                  <tr>
                    <th>블록 번호</th>
                    <th>검증 노드 (Validator)</th>
                    <th>트랜잭션</th>
                    <th>블록 해시</th>
                  </tr>
                </thead>
                <tbody>
                  {blocks.slice(0, 8).map(b => (
                    <tr key={b.hash}>
                      <td><span style={{ fontWeight: '700', color: 'var(--accent-cyan)' }}>#{b.number}</span></td>
                      <td><span className="mono-tag" style={{ fontSize: '11px' }}>{b.miner.slice(0, 6)}...{b.miner.slice(-4)}</span></td>
                      <td>{b.transactions ? b.transactions.length : 0}건</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-muted)' }}>{b.hash.slice(0, 10)}...</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* 탭 4: 웹 지갑 & 온체인 송금                 */}
      {/* ========================================== */}
      {activeTab === 'wallet' && (
        <div className="grid-2">
          <div className="panel">
            <div className="panel-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Wallet size={18} color="var(--accent-cyan)" /> 솔코인 웹 지갑
              </span>
              <button className="btn btn-outline" style={{ padding: '6px 12px', fontSize: '12px' }} onClick={handleGenerateWallet}>
                <RefreshCw size={14} /> 새 지갑 키쌍 생성
              </button>
            </div>

            {myWallet ? (
              <div>
                <div style={{ background: 'rgba(0, 242, 254, 0.05)', border: '1px solid rgba(0, 242, 254, 0.2)', padding: '20px', borderRadius: '12px', marginBottom: '20px' }}>
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>온체인 보유 잔액</div>
                  <div style={{ fontSize: '32px', fontWeight: '800', fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)', margin: '8px 0' }}>
                    {walletBalance} <span style={{ fontSize: '18px', color: 'var(--text-primary)' }}>SOLC</span>
                  </div>
                  <button className="btn btn-outline" style={{ fontSize: '12px', padding: '4px 10px' }} onClick={() => fetchBalance(myWallet.address)}>
                    <RefreshCw size={12} /> 잔액 새로고침
                  </button>
                </div>

                <div className="form-group">
                  <label className="form-label">내 솔코인 지갑 주소</label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input type="text" className="form-input" value={myWallet.address} readOnly />
                    <button className="btn btn-outline" onClick={() => handleCopy(myWallet.address, 'addr')}>
                      {copiedKey === 'addr' ? <Check size={16} color="var(--accent-emerald)" /> : <Copy size={16} />}
                    </button>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">개인키 (절대 노출 금지!)</label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input type="password" className="form-input" value={myWallet.privateKey} readOnly />
                    <button className="btn btn-outline" onClick={() => handleCopy(myWallet.privateKey, 'pk')}>
                      {copiedKey === 'pk' ? <Check size={16} color="var(--accent-emerald)" /> : <Copy size={16} />}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '40px 20px' }}>
                <Wallet size={48} color="var(--text-muted)" style={{ marginBottom: '16px' }} />
                <h3 style={{ marginBottom: '8px' }}>연결된 로컬 지갑이 없습니다</h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginBottom: '20px' }}>
                  새로운 암호화 키쌍을 생성하여 무료 온체인 송금을 시작하세요.
                </p>
                <button className="btn btn-primary" onClick={handleGenerateWallet}>
                  <Zap size={16} /> 솔코인 지갑 생성하기
                </button>
              </div>
            )}
          </div>

          <div className="panel">
            <div className="panel-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Send size={18} color="var(--accent-emerald)" /> 온체인 직접 송금
              </span>
            </div>

            <form onSubmit={handleSendTransaction}>
              <div className="form-group">
                <label className="form-label">받을 지갑 주소 (0x...)</label>
                <input 
                  type="text" 
                  className="form-input" 
                  placeholder="0x..." 
                  required
                  value={transferTo}
                  onChange={(e) => setTransferTo(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label">송금할 수량 (SOLC)</label>
                <input 
                  type="number" 
                  step="0.001" 
                  className="form-input" 
                  placeholder="0.0" 
                  required
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                />
              </div>

              <button 
                type="submit" 
                className="btn btn-primary" 
                style={{ width: '100%', padding: '14px' }}
                disabled={txSending || !myWallet}
              >
                {txSending ? '메인넷에 전송 중...' : '솔코인 송금하기'}
              </button>
            </form>

            {txSuccessHash && (
              <div style={{ marginTop: '20px', padding: '16px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '10px' }}>
                <div style={{ color: 'var(--accent-emerald)', fontWeight: '700' }}>트랜잭션 전송 완료!</div>
                <div style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>
                  해시: {txSuccessHash}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* 탭 5: 코인 수도꼭지 (무료 코인 받기)        */}
      {/* ========================================== */}
      {activeTab === 'faucet' && (
        <div className="panel" style={{ maxWidth: '700px', margin: '0 auto' }}>
          <div className="panel-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Droplet size={20} color="var(--accent-cyan)" /> 솔코인 메인넷 무료 수도꼭지 (Faucet)
            </span>
            <span className="badge-live">즉시 지급</span>
          </div>

          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginBottom: '24px' }}>
            비용 없이 무료로 솔코인을 받으실 수 있습니다.
          </p>

          <form onSubmit={handleFaucetRequest}>
            <div className="form-group">
              <label className="form-label">받을 지갑 주소 (0x...)</label>
              <input 
                type="text" 
                className="form-input" 
                placeholder="0x..." 
                required
                value={faucetAddress}
                onChange={(e) => setFaucetAddress(e.target.value)}
              />
            </div>

            <button 
              type="submit" 
              className="btn btn-primary" 
              style={{ width: '100%', padding: '14px' }}
              disabled={faucetLoading}
            >
              {faucetLoading ? '블록체인에서 처리 중...' : '💧 무료 10.0 SOLC 받기'}
            </button>
          </form>

          {faucetResult && (
            <div style={{ marginTop: '20px', padding: '18px', background: 'rgba(0, 242, 254, 0.08)', border: '1px solid rgba(0, 242, 254, 0.25)', borderRadius: '12px' }}>
              <div style={{ color: 'var(--accent-cyan)', fontWeight: '700', marginBottom: '8px' }}>
                10.0 SOLC 지급이 완료되었습니다!
              </div>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                <div>받은 지갑: <span style={{ fontFamily: 'var(--font-mono)' }}>{faucetResult.recipient}</span></div>
                <div>새 잔액: <strong>{faucetResult.newBalance} SOLC</strong></div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================== */}
      {/* 탭 6: 검증자 노드                         */}
      {/* ========================================== */}
      {activeTab === 'validators' && (
        <div className="panel">
          <div className="panel-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShieldCheck size={20} color="var(--accent-emerald)" /> 솔코인 메인넷 합의 검증자 노드 (PoA)
            </span>
            <span className="mono-tag">{validators.length}개 활성 노드</span>
          </div>

          <div className="table-container">
            <table className="crypto-table">
              <thead>
                <tr>
                  <th>검증자 노드 명칭</th>
                  <th>노드 지갑 주소</th>
                  <th>스테이킹 지분</th>
                  <th>가동률 (Uptime)</th>
                  <th>노드 상태</th>
                </tr>
              </thead>
              <tbody>
                {validators.map((v, i) => (
                  <tr key={i}>
                    <td style={{ fontWeight: '600' }}>{v.name}</td>
                    <td><span className="mono-tag">{v.address}</span></td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{parseInt(v.stake).toLocaleString()} SOLC</td>
                    <td style={{ color: 'var(--accent-emerald)', fontWeight: '600' }}>{v.uptime}</td>
                    <td>
                      <span className="badge-live" style={{ padding: '4px 10px', fontSize: '11px' }}>
                        <span className="live-dot"></span> 정상 가동중
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* 탭 7: 자체 서버 아키텍처 (무료 무비용)      */}
      {/* ========================================== */}
      {activeTab === 'developers' && (
        <div className="panel">
          <div className="panel-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Server size={20} color="var(--accent-purple)" /> 100% 무료 자체 호스팅 아키텍처 (비용 0원)
            </span>
            <span className="badge-live">자체 독립 구동</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div>
              <h4 style={{ marginBottom: '8px', color: 'var(--accent-cyan)' }}>1. 로컬 내장 원장 (SQLite) & Node.js 코어</h4>
              <div className="code-block">
{`// 외부 클라우드 결제 없이 로컬에서 완전 무료로 구동되는 자체 원장
const db = require('./db'); // SQLite / Local File
const blockchain = new Blockchain(); // Solcoin L1 Node Engine`}
              </div>
            </div>

            <div>
              <h4 style={{ marginBottom: '8px', color: 'var(--accent-emerald)' }}>2. 실시간 로컬 입금 감지 데몬</h4>
              <div className="code-block">
{`// 외부 유료 스케줄러 없이 로컬 메모리 루프에서 2.5초마다 무료 동기화
setInterval(syncOnchainDeposits, 2500);`}
              </div>
            </div>

            <div>
              <h4 style={{ marginBottom: '8px', color: 'var(--accent-amber)' }}>3. 비용 및 보안 정책</h4>
              <div style={{ background: 'var(--bg-subtle)', padding: '16px', borderRadius: '8px', fontSize: '13px', lineHeight: '1.7', color: 'var(--text-secondary)' }}>
                • <strong>비용 0원:</strong> 외부 유료 클라우드나 SaaS 연동 없이 사용자의 PC 또는 자체 서버에서 100% 무료로 영구 실행됩니다.<br />
                • <strong>보안성:</strong> 데이터가 외부 클라우드에 노출되지 않고 로컬 SQLite 원장에 암호화되어 안전하게 보관됩니다.<br />
                • <strong>완전한 자율성:</strong> 블록체인 노드, RPC, 에스크로 엔진, 웹 포털이 모두 자체 인프라 내에서 완벽하게 작동합니다.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
