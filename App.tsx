import React, { useState, useEffect, useRef } from 'react';
import DashboardHeader from './components/DashboardHeader';
import SalesTable from './components/SalesTable';
import SettingsModal from './components/SettingsModal';
import TelegramSendModal from './components/TelegramSendModal';
import ConfirmDeleteModal from './components/ConfirmDeleteModal';
import ConfirmResetModal from './components/ConfirmResetModal';
import LoginModal from './components/LoginModal';
import { spreadsheetService } from './services/spreadsheetService';
import { telegramService } from './services/telegramService';
import { DashboardState, Days, BrandSalesRecord, ShiftData } from './types';
import { INITIAL_RECORDS, createEmptyRecord, DAYS_LIST } from './constants';
import { auth, db, googleProvider, signInWithPopup, onAuthStateChanged, doc, getDoc, setDoc, onSnapshot, User, OperationType, handleFirestoreError, Timestamp } from './firebase';

const App: React.FC = () => {
  const [state, setState] = useState<DashboardState>({
    storeName: '',
    period: '',
    records: INITIAL_RECORDS,
  });
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [config, setConfig] = useState<{
    telegramBotToken: string;
    telegramChatId: string;
    telegramThreadId: string;
    spreadsheetApiUrl: string;
  } | null>(null);
  
  const [isSyncing, setIsSyncing] = useState(false);
  const [isAutoSaving, setIsAutoSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isTelegramOpen, setIsTelegramOpen] = useState(false);
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [isSendingTelegram, setIsSendingTelegram] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BrandSalesRecord | null>(null);
  const [notification, setNotification] = useState<{message: string, type: 'success' | 'error'} | null>(null);
  
  const isFirstLoad = useRef(true);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Config Listener
  useEffect(() => {
    if (!user) return;
    
    const configDoc = doc(db, 'config', 'global');
    const unsubscribe = onSnapshot(configDoc, (snapshot) => {
      if (snapshot.exists()) {
        setConfig(snapshot.data() as any);
      } else {
        // Set defaults if not exists
        const defaults = {
          telegramBotToken: '7983308698:AAH1GpbLmORe7ndb8UQTE7TcwU7gBQzDhzs',
          telegramChatId: '-1003683964200',
          telegramThreadId: '65',
          spreadsheetApiUrl: 'https://script.google.com/macros/s/AKfycbzEwQdTobEOf-yQ-mL3B6b9XGY4kEBQ9XIoBvSXlTfx-VCFYVC1mYvZBdCNFDHztzI/exec'
        };
        setConfig(defaults);
        // Only admin can write, so we don't auto-create here to avoid permission errors for non-admins
      }
    }, (error) => {
      console.error("Config listener error:", error);
    });
    
    return () => unsubscribe();
  }, [user]);

  // Data Listener (Real-time shared database)
  useEffect(() => {
    if (!user || !state.period) return;

    const dataDoc = doc(db, 'sales_data', state.period);
    const unsubscribe = onSnapshot(dataDoc, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        setState(prev => ({
          ...prev,
          storeName: data.storeName,
          records: data.records
        }));
      }
    }, (error) => {
      console.error("Data listener error:", error);
    });

    return () => unsubscribe();
  }, [user, state.period]);

  useEffect(() => {
    const init = async () => {
      if (!isAuthReady) return;
      
      if (!user) {
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setIsSyncing(true);
        
        // Default period if none
        const currentPeriod = state.period || '05–11 Maret 2026';
        
        // Try to fetch from Firestore first
        const dataDoc = doc(db, 'sales_data', currentPeriod);
        const snapshot = await getDoc(dataDoc);
        
        if (snapshot.exists()) {
          const data = snapshot.data();
          setState({ 
            storeName: data.storeName, 
            period: currentPeriod, 
            records: data.records 
          });
        } else {
          // Fallback to Spreadsheet if Firestore is empty for this period
          const data = await spreadsheetService.fetchData(currentPeriod);
          if (data) {
            setState({ 
              storeName: data.storeName || '', 
              period: currentPeriod, 
              records: data.records || [] 
            });
            // Save to Firestore for future shared access
            await setDoc(dataDoc, {
              ...data,
              updatedAt: Timestamp.now()
            });
          }
        }
      } catch (err) {
        console.error("Init error:", err);
      } finally {
        setIsSyncing(false);
        setIsLoading(false);
        isFirstLoad.current = false;
      }
    };
    init();
  }, [isAuthReady, user]);

  const handlePeriodChange = async (newPeriod: string) => {
    if (!user) return;
    
    try {
      setIsLoading(true);
      setIsSyncing(true);
      
      const dataDoc = doc(db, 'sales_data', newPeriod);
      const snapshot = await getDoc(dataDoc);
      
      if (snapshot.exists()) {
        const data = snapshot.data();
        setState({ 
          storeName: data.storeName, 
          period: newPeriod, 
          records: data.records 
        });
        setNotification({ message: `Data dimuat untuk periode ${newPeriod}`, type: 'success' });
      } else {
        // Try spreadsheet
        const dataForNewPeriod = await spreadsheetService.fetchData(newPeriod);
        if (dataForNewPeriod && Array.isArray(dataForNewPeriod.records) && dataForNewPeriod.records.length > 0) {
          setState({ ...dataForNewPeriod, period: newPeriod });
          setNotification({ message: `Data dimuat untuk periode ${newPeriod}`, type: 'success' });
          // Save to Firestore
          await setDoc(dataDoc, {
            ...dataForNewPeriod,
            updatedAt: Timestamp.now()
          });
        } else {
          setState(prev => ({ 
            ...prev, 
            period: newPeriod, 
            records: [] 
          }));
          setNotification({ message: `Periode baru: ${newPeriod}. Tabel dimulai dalam keadaan kosong.`, type: 'success' });
        }
      }
    } catch (err) {
      setNotification({ message: 'Gagal memuat data periode.', type: 'error' });
    } finally {
      setIsSyncing(false);
      setIsLoading(false);
      setTimeout(() => setNotification(null), 3000);
    }
  };

  const handleLogin = async () => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      setUser(result.user);
      setNotification({ message: 'Login berhasil!', type: 'success' });
    } catch (error) {
      console.error("Login error:", error);
      setNotification({ message: 'Login gagal.', type: 'error' });
    } finally {
      setTimeout(() => setNotification(null), 3000);
    }
  };

  const handleLogout = async () => {
    try {
      await auth.signOut();
      setNotification({ message: 'Logout berhasil!', type: 'success' });
    } catch (error) {
      console.error("Logout error:", error);
    } finally {
      setTimeout(() => setNotification(null), 3000);
    }
  };

  useEffect(() => {
    if (isLoading || isFirstLoad.current || !user || !state.period) return;

    setIsAutoSaving(true);
    const timer = setTimeout(async () => {
      try {
        // Save to Firestore (Shared Database)
        const dataDoc = doc(db, 'sales_data', state.period);
        await setDoc(dataDoc, {
          ...state,
          updatedAt: Timestamp.now()
        });
        
        // Also sync to Spreadsheet if URL is configured
        if (config?.spreadsheetApiUrl) {
          await spreadsheetService.saveData(state, config.spreadsheetApiUrl);
        }
      } catch (error) {
        console.error("Auto-save error:", error);
      } finally {
        setIsAutoSaving(false);
      }
    }, 2000); 

    return () => clearTimeout(timer);
  }, [state, isLoading, user, config]);


  const handleUpdate = (id: string, field: string, value: any, day?: Days, shift?: 'shift1' | 'shift2') => {
    setState(prev => {
      const recordIndex = prev.records.findIndex(r => r.id === id);
      if (recordIndex === -1) return prev;
      const newRecords = [...prev.records];
      const record = { ...newRecords[recordIndex] };
      if (field === 'brand') record.brand = value;
      else if (field === 'target') record.target = value;
      else if (field === 'sales' && day && shift) {
        record.sales = { ...record.sales, [day]: { ...record.sales[day], [shift]: value } };
      }
      newRecords[recordIndex] = record;
      return { ...prev, records: newRecords };
    });
  };

  const handleAddRow = () => {
    setState(prev => ({ ...prev, records: [...prev.records, createEmptyRecord('')] }));
  };

  const initiateDeleteRow = (id: string) => {
    const target = state.records.find(r => r.id === id);
    if (target) setDeleteTarget(target);
  };

  const confirmDeleteRow = () => {
    if (deleteTarget) {
      setState(prev => ({ ...prev, records: prev.records.filter(r => r.id !== deleteTarget.id) }));
      setDeleteTarget(null);
      setNotification({ message: 'Baris berhasil dihapus.', type: 'success' });
      setTimeout(() => setNotification(null), 2000);
    }
  };

  const handleResetConfirm = () => {
    setState(prev => ({
      ...prev,
      records: prev.records.map(rec => ({
        ...rec,
        sales: {
          kamis: { shift1: 0, shift2: 0 },
          jumat: { shift1: 0, shift2: 0 },
          sabtu: { shift1: 0, shift2: 0 },
          minggu: { shift1: 0, shift2: 0 },
          senin: { shift1: 0, shift2: 0 },
          selasa: { shift1: 0, shift2: 0 },
          rabu: { shift1: 0, shift2: 0 },
        }
      }))
    }));
    setIsResetOpen(false);
    setNotification({ message: 'Data penjualan berhasil direset!', type: 'success' });
    setTimeout(() => setNotification(null), 3000);
  };

  const handleSync = async () => {
    setIsSyncing(true);
    const success = await spreadsheetService.saveData(state);
    setNotification({ message: success ? 'Sync Berhasil!' : 'Sync Gagal!', type: success ? 'success' : 'error' });
    setIsSyncing(false);
    setTimeout(() => setNotification(null), 3000);
  };

  const handleSaveSettings = async (url: string, tgToken: string, tgChatId: string, tgThreadId: string) => {
    if (!user) return;
    
    console.log("Saving settings for user:", user.email);
    try {
      const configDoc = doc(db, 'config', 'global');
      await setDoc(configDoc, {
        telegramBotToken: tgToken,
        telegramChatId: tgChatId,
        telegramThreadId: tgThreadId,
        spreadsheetApiUrl: url
      });
      setNotification({ message: 'Pengaturan disimpan ke Cloud!', type: 'success' });
    } catch (error) {
      console.error("Save settings error:", error);
      setNotification({ message: 'Gagal menyimpan pengaturan. Pastikan Anda Admin.', type: 'error' });
    } finally {
      setTimeout(() => setNotification(null), 3000);
    }
  };

  const handleSendTelegram = async (day: Days) => {
    if (!config?.telegramBotToken || !config?.telegramChatId) {
      setNotification({ message: 'Lengkapi Bot Token & Chat ID di Pengaturan!', type: 'error' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    setIsSendingTelegram(true);
    const message = telegramService.formatMessage(state.storeName, state.period, day, state.records);
    const success = await telegramService.sendMessage(config.telegramBotToken, config.telegramChatId, message, config.telegramThreadId || undefined);
    
    setNotification({ 
      message: success ? `Laporan ${day} terkirim ke Telegram!` : 'Gagal mengirim ke Telegram.', 
      type: success ? 'success' : 'error' 
    });
    
    setIsSendingTelegram(false);
    if (success) setIsTelegramOpen(false);
    setTimeout(() => setNotification(null), 3000);
  };

  const handleExport = () => {
    const XLSX = (window as any).XLSX;
    const worksheetData = state.records.map(rec => {
      const total = (Object.values(rec.sales) as ShiftData[]).reduce((acc: number, d: ShiftData) => acc + (Number(d.shift1) || 0) + (Number(d.shift2) || 0), 0);
      return { 
        'Brand': rec.brand, 
        'Target': rec.target, 
        'Total Sales': total, 
        'Achievement %': rec.target > 0 ? ((total / rec.target) * 100).toFixed(2) : '0.00' 
      };
    });
    const ws = XLSX.utils.json_to_sheet(worksheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Sales");
    XLSX.writeFile(wb, `Sales_${state.period}.xlsx`);
  };

  const handleOpenSettingsRequest = () => {
    if (user?.email?.toLowerCase() === 'ardhie60@gmail.com') {
      setIsSettingsOpen(true);
    } else {
      setIsLoginOpen(true);
    }
  };

  const handleLoginSuccess = () => {
    setIsLoginOpen(false);
    setIsSettingsOpen(true);
  };

  if (!isAuthReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600 mx-auto mb-4"></div>
          <p className="text-slate-600 font-medium">Memuat Aplikasi...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md w-full bg-white p-8 rounded-[2rem] shadow-2xl text-center border border-slate-100">
          <div className="w-20 h-20 bg-teal-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <i className="fa-solid fa-shop text-teal-600 text-3xl"></i>
          </div>
          <h1 className="text-2xl font-bold text-slate-800 mb-2">Sales Promosi</h1>
          <p className="text-slate-500 mb-8">Silakan login untuk mengakses dashboard penjualan Anda.</p>
          <button 
            onClick={handleLogin}
            className="w-full py-4 px-6 bg-teal-600 hover:bg-teal-700 text-white rounded-2xl font-semibold transition-all shadow-lg shadow-teal-100 flex items-center justify-center gap-3"
          >
            <i className="fa-brands fa-google"></i>
            Login dengan Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f1f5f9] p-4 md:p-8 selection:bg-teal-100 selection:text-teal-900">
      <div className="max-w-[1440px] mx-auto">
        <div className="flex justify-end mb-4">
          <button 
            onClick={handleLogout}
            className="text-xs font-medium text-slate-400 hover:text-red-500 transition-colors flex items-center gap-2"
          >
            <i className="fa-solid fa-right-from-bracket"></i>
            Logout ({user.email})
          </button>
        </div>
        <header className="flex flex-col lg:flex-row lg:items-center justify-between mb-8 gap-6 bg-white p-6 md:p-8 rounded-[2rem] shadow-xl border border-white relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-64 h-64 bg-teal-50 rounded-full -mr-20 -mt-20 opacity-50 group-hover:scale-110 transition-transform duration-700"></div>
          
          <div className="flex flex-col sm:flex-row items-center gap-6 relative z-10 w-full lg:w-auto">
            <div className="relative shrink-0">
              <div className="absolute -inset-2 bg-gradient-to-tr from-teal-500 via-blue-500 to-indigo-400 rounded-full blur-md opacity-40 group-hover:opacity-60 transition duration-500"></div>
              <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-full border-4 border-white shadow-2xl bg-slate-900 flex items-center justify-center overflow-hidden">
                <svg viewBox="0 0 100 100" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-[0_0_8px_rgba(45,212,191,0.5)]">
                  <rect x="25" y="30" width="50" height="40" rx="10" fill="#f8fafc" stroke="#334155" strokeWidth="2" />
                  <rect x="32" y="38" width="36" height="15" rx="5" fill="#334155" />
                  <circle cx="40" cy="45" r="3.5" fill="#2dd4bf" className="animate-pulse" />
                  <circle cx="60" cy="45" r="3.5" fill="#2dd4bf" className="animate-pulse" />
                  <path d="M40 60 Q50 67 60 60" fill="none" stroke="#334155" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="40" y1="30" x2="35" y2="18" stroke="#334155" strokeWidth="2" />
                  <line x1="60" y1="30" x2="65" y2="18" stroke="#334155" strokeWidth="2" />
                  <circle cx="35" cy="16" r="3.5" fill="#2dd4bf" />
                  <circle cx="65" cy="16" r="3.5" fill="#2dd4bf" />
                  <path d="M35 70 L65 70 L62 82 L38 82 Z" fill="#94a3b8" stroke="#334155" strokeWidth="1.5" />
                </svg>
              </div>
            </div>
            
            <div className="flex flex-col items-center sm:items-start text-center sm:text-left">
              <div className="lighting-outline">
                <div className="lighting-outline-inner">
                  <h1 className="text-[1.75rem] sm:text-3xl md:text-4xl lg:text-5xl font-black text-slate-800 tracking-tighter flex items-center gap-1.5 leading-tight">
                    SALES <span className="text-transparent bg-clip-text bg-gradient-to-r from-teal-600 to-indigo-600">PROMOSI</span>
                  </h1>
                </div>
              </div>
              <p className="text-slate-400 font-bold text-[0.6rem] sm:text-xs uppercase tracking-[0.3em] mt-3 sm:mt-1 ml-0 sm:ml-1">Weekly Management System</p>
            </div>
          </div>

          <div className="hidden sm:flex flex-col items-end gap-3 relative z-10">
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 shadow-inner flex flex-col items-end">
              <div className="flex items-center gap-3 text-[11px] font-black text-slate-400 uppercase tracking-widest mb-1">
                <div className="relative flex h-3 w-3">
                  <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${isAutoSaving || isSyncing ? 'bg-amber-400' : 'bg-teal-400'}`}></span>
                  <span className={`relative inline-flex rounded-full h-3 w-3 ${isAutoSaving || isSyncing ? 'bg-amber-500' : 'bg-teal-500'}`}></span>
                </div>
                {isAutoSaving ? 'Auto-Saving' : isSyncing ? 'Synchronizing' : 'Cloud Connected'}
              </div>
              <div className="text-[10px] text-slate-300 font-medium">Database: Cloud Firestore + Google Sheets</div>
            </div>
          </div>
        </header>

        {notification && (
          <div className={`fixed top-6 right-6 z-[100] px-8 py-4 rounded-2xl shadow-2xl flex items-center gap-4 animate-in slide-in-from-right duration-500 border-l-4 ${notification.type === 'success' ? 'bg-white border-teal-500 text-teal-900' : 'bg-white border-rose-500 text-rose-900'}`}>
            <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${notification.type === 'success' ? 'bg-teal-50 text-teal-500' : 'bg-rose-50 text-rose-500'}`}>
              <i className={`fas ${notification.type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}`}></i>
            </div>
            <div>
              <p className="font-extrabold text-sm uppercase tracking-wide">{notification.type === 'success' ? 'Success' : 'Attention'}</p>
              <p className="text-xs font-medium opacity-70">{notification.message}</p>
            </div>
          </div>
        )}

        <DashboardHeader
          storeName={state.storeName}
          period={state.period}
          onStoreChange={(val) => setState(prev => ({ ...prev, storeName: val }))}
          onPeriodChange={handlePeriodChange}
          onExport={handleExport}
          onSync={handleSync}
          onOpenSettings={handleOpenSettingsRequest}
          onOpenTelegram={() => setIsTelegramOpen(true)}
          onReset={() => setIsResetOpen(true)}
          isSyncing={isSyncing}
        />

        <div className={`bg-white rounded-[2.5rem] shadow-2xl shadow-slate-200/50 border border-slate-100 p-3 overflow-hidden transition-all duration-700 ${isLoading ? 'opacity-40 blur-sm scale-[0.99]' : 'opacity-100 scale-100'}`}>
          <SalesTable records={state.records} onUpdate={handleUpdate} onAddRow={handleAddRow} onDeleteRow={initiateDeleteRow} />
        </div>

        <LoginModal isOpen={isLoginOpen} onClose={() => setIsLoginOpen(false)} onSuccess={handleLoginSuccess} />
        <SettingsModal 
          isOpen={isSettingsOpen} 
          onClose={() => setIsSettingsOpen(false)} 
          onSave={handleSaveSettings} 
          initialConfig={config}
        />
        
        <TelegramSendModal 
          isOpen={isTelegramOpen} 
          onClose={() => setIsTelegramOpen(false)} 
          onSend={handleSendTelegram}
          isSending={isSendingTelegram}
        />

        <ConfirmDeleteModal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={confirmDeleteRow} brandName={deleteTarget?.brand || ''} />
        <ConfirmResetModal isOpen={isResetOpen} onClose={() => setIsResetOpen(false)} onConfirm={handleResetConfirm} />
        
        <footer className="mt-12 text-center text-slate-400 py-10 border-t border-slate-200/60 flex flex-col items-center gap-4">
          <div className="flex gap-6 font-black uppercase tracking-[0.4em] text-[10px]">
            <span className="text-rose-400 hover:text-rose-500 transition-colors cursor-default">Precision</span>
            <span className="text-blue-400 hover:text-blue-500 transition-colors cursor-default">Performance</span>
            <span className="text-teal-400 hover:text-teal-500 transition-colors cursor-default">Productivity</span>
          </div>
          <div className="flex flex-col gap-1">
            <p className="font-semibold text-xs tracking-tight text-slate-500 uppercase">&copy; 2026 Sales Promosi Dashboard Professional</p>
            <p className="text-[10px] font-bold text-slate-400 tracking-wider">Design & System by <span className="text-indigo-500">baba nasrull</span></p>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default App;