import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BarChart3, BellRing, CalendarDays, Check, CheckSquare, ChevronDown, ChevronLeft, ChevronRight, Clock, Download, Eye, EyeOff, Fingerprint, GripVertical, Heart, History, Home, Lock, Menu, PiggyBank, Plus, Receipt, RotateCcw, Settings, ShieldCheck, Sparkles, Sun, TrendingDown, TrendingUp, Upload, Users, Wallet, Waves, X, Trash2, Pencil, Undo2 } from 'lucide-react';
import type { ExpenseRow, Store } from './lib/types';
import { loadStore, saveStore, ensureCurrentMonth, getActiveMonth, setActiveMonth, upsertRow, deleteRow, clearMonth, setBudget, updateSchema, deleteHistoryMonth } from './lib/storage';
import { monthlyTotal, remainingBudget, todaysExpense } from './lib/calculator';
import { currentMonthKey, downloadFile, formatINR, formatMonthLabel, MONTH_NAMES, todayISO, uid } from './lib/utils';
import {
  type AppNotifPermission,
  type ExactAlarmStatus,
  type MobileLockSupport,
  MAX_DAILY_CHECKIN_SLOTS,
  authenticateWithMobileLock,
  checkExactAlarmSetting,
  checkMobileLockSupport,
  ensureFirstOpenNotificationPrompt,
  fireAppNotification,
  getAppNotifPermission,
  getLaunchLockState,
  initNotificationChannel,
  isNativeMobile,
  normalizeDailyTimesList,
  openExactAlarmSettings,
  parseDailyTime,
  requestAppNotifPermission,
  scheduleDailyCheckInNotifications,
  subscribeAndroidBackButton,
  subscribeAppBackgroundLock,
  subscribeMobileLockState,
  syncMobileLockConfig,
  syncStatusBarTheme,
} from './lib/nativeMobile';
import { MobileLockScreen } from './components/MobileLockScreen';
import { exportMonthCSV } from './lib/csv';
import { ToastProvider, useToast } from './components/Toast';
import { DnaWaveBackground } from './components/DnaWaveBackground';
import { DailyExpenseTracker } from './components/expenses/DailyExpenseTracker';
import { HomeCalendarModal } from './components/HomeCalendarModal';
import { SalaryTracker } from './components/SalaryTracker';
import { WalletEntrySheet } from './components/wallet/WalletEntrySheet';
import { LS_KEY as WALLET_LS_KEY, loadSalaryStore, type EntryKind, type SalaryEntry } from './components/wallet/types';
import { TodoReminder, useTodoReminderWatcher } from './components/TodoReminder';
import { DailyNatureBanner } from './components/DailyNatureBanner';
import { useAnimatedNumber } from './lib/useAnimatedNumber';
import { type DailyQuote, ensureInitialDailyQuote, fetchLiveDailyQuote, getDailyQuoteTheme } from './lib/dailyQuote';

const LS_LAST_BACKUP='busExpenseTracker.lastBackup';
const LS_BG_STYLE='bet-bg-style';
const LS_USER_NAME='bet-user-name';
const LS_NAME_COLOR='bet-name-color';
const LS_NAME_GRADIENT='bet-name-gradient';

const DEFAULT_NAME_GRADIENT:[string,string,string]=['#7dd3fc','#a5f3fc','#fde68a'];

const GRADIENT_PRESETS:Array<{label:string;stops:[string,string,string]}>=[
  {label:'Aurora Gold',stops:['#7dd3fc','#a5f3fc','#fde68a']},
  {label:'Ocean Ice',stops:['#60a5fa','#67e8f9','#ffffff']},
  {label:'Emerald Sky',stops:['#6ee7b7','#67e8f9','#bae6fd']},
  {label:'Royal Rose',stops:['#c4b5fd','#f9a8d4','#fde68a']},
];

function loadNameGradient():[string,string,string]{
  try{
    const raw=localStorage.getItem(LS_NAME_GRADIENT);
    const parsed=raw?JSON.parse(raw):null;
    if(Array.isArray(parsed)&&parsed.length===3&&parsed.every(c=>typeof c==='string'&&/^#[0-9a-f]{3,8}$/i.test(c))){
      return [parsed[0],parsed[1],parsed[2]];
    }
  }catch{/* ignore */}
  return DEFAULT_NAME_GRADIENT;
}

const NAME_COLOR_PRESETS=[
  {id:'white',label:'Pure White',hex:'#ffffff',cls:'text-white'},
  {id:'sky',label:'Ice Sky',hex:'#bae6fd',cls:'text-sky-200'},
  {id:'cyan',label:'Aqua Cyan',hex:'#a5f3fc',cls:'text-cyan-200'},
  {id:'emerald',label:'Mint Emerald',hex:'#a7f3d0',cls:'text-emerald-200'},
  {id:'amber',label:'Warm Gold',hex:'#fde68a',cls:'text-amber-200'},
  {id:'rose',label:'Soft Coral',hex:'#fecdd3',cls:'text-rose-200'},
  {id:'violet',label:'Lavender',hex:'#ddd6fe',cls:'text-violet-200'},
] as const;

function getNameColorProps(nameColor:string,gradient:[string,string,string]):{className:string;style?:React.CSSProperties}{
  if(nameColor==='dynamic'){
    return {
      className:'bg-clip-text text-transparent',
      style:{backgroundImage:`linear-gradient(90deg, ${gradient[0]} 0%, ${gradient[1]} 50%, ${gradient[2]} 100%)`},
    };
  }
  const preset=NAME_COLOR_PRESETS.find(p=>p.id===nameColor);
  if(preset)return {className:preset.cls};
  if(/^#[0-9a-f]{3,8}$/i.test(nameColor))return {className:'',style:{color:nameColor}};
  return {className:'text-white'};
}

type Tab='home'|'expenses'|'history'|'stats'|'salary'|'todos'|'settings';
type BgStyle='dynamic'|'classic';
const TAB_ORDER:Tab[]=['home','expenses','salary','stats','history','todos','settings'];
const SWIPE_TABS:Tab[]=['home','expenses','salary','stats'];
const CARD_NOTCH_SVG=`data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="70" height="70" viewBox="0 0 70 70"><path d="M 0 0 Q 19 0 19 19 L 19 22 A 29 29 0 0 0 48 51 L 51 51 Q 70 51 70 70 L 70 0 Z" fill="black"/></svg>')}`;

const FLOATING_SHAPES=[
  {left:'6%',size:44,dur:'19s',delay:'0s',kind:'outline',color:'border-sky-400/45 dark:border-indigo-400/35'},
  {left:'18%',size:16,dur:'15s',delay:'-4s',kind:'dot',color:'bg-sky-400/40 dark:bg-cyan-400/30'},
  {left:'28%',size:54,dur:'24s',delay:'-9s',kind:'outline',color:'border-indigo-400/35 dark:border-cyan-400/30'},
  {left:'42%',size:22,dur:'17s',delay:'-2s',kind:'solid',color:'bg-cyan-400/25 dark:bg-cyan-400/25'},
  {left:'56%',size:38,dur:'21s',delay:'-12s',kind:'outline',color:'border-cyan-400/40 dark:border-sky-400/30'},
  {left:'68%',size:14,dur:'14s',delay:'-6s',kind:'dot',color:'bg-indigo-400/35 dark:bg-emerald-400/30'},
  {left:'78%',size:50,dur:'22s',delay:'-15s',kind:'outline',color:'border-cyan-400/35 dark:border-teal-400/25'},
  {left:'90%',size:26,dur:'18s',delay:'-8s',kind:'solid',color:'bg-sky-300/35 dark:bg-indigo-500/25'},
];

const FloatingShapes=memo(function FloatingShapes(){
  return <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
    {FLOATING_SHAPES.map((s,idx)=><span key={idx} style={{left:s.left,width:s.size,height:s.size,'--dur':s.dur,'--delay':s.delay} as React.CSSProperties} className={`float-shape ${s.kind==='outline'?'rounded-2xl border-2 bg-transparent':s.kind==='dot'?'rounded-full':'rounded-xl'} ${s.color}`}/>)}
  </div>;
});

function Tracker(){
  const {notify}=useToast();
  const dueTodoCount=useTodoReminderWatcher(notify);
  const [store,setStore]=useState<Store>(()=>ensureCurrentMonth(loadStore()));
  const [tab,setTab]=useState<Tab>('home');
  const [tabDir,setTabDir]=useState<'right'|'left'>('right');
  const [themeWave,setThemeWave]=useState<{key:number;x:number;y:number;toDark:boolean}|null>(null);
  const [insertBurst,setInsertBurst]=useState<{key:number;label:string;sub?:string}|null>(null);
  const [flashKey,setFlashKey]=useState(0);
  const [sheet,setSheet]=useState(false);
  const [addChooserOpen,setAddChooserOpen]=useState(false);
  const [homeWalletKind,setHomeWalletKind]=useState<EntryKind|null>(null);
  const [walletVersion,setWalletVersion]=useState(0);
  const [editing,setEditing]=useState<ExpenseRow|null>(null);
  const [draftAmount,setDraftAmount]=useState('');
  const [draftAmounts,setDraftAmounts]=useState<Record<string,string>>({});
  const [draftColumn,setDraftColumn]=useState('');
  const [focusColumn,setFocusColumn]=useState('');
  const [draftDate,setDraftDate]=useState(todayISO());
  const [draftNote,setDraftNote]=useState('');
  const [undo,setUndo]=useState<{label:string;action:()=>void}|null>(null);
  const [dark,setDark]=useState(()=>localStorage.getItem('bet-dark')?localStorage.getItem('bet-dark')==='1':matchMedia('(prefers-color-scheme: dark)').matches);
  const [bgStyle,setBgStyle]=useState<BgStyle>(()=>localStorage.getItem(LS_BG_STYLE)==='classic'?'classic':'dynamic');
  const [userName,setUserName]=useState(()=>localStorage.getItem(LS_USER_NAME)?.trim()||'');
  const [nameColor,setNameColor]=useState(()=>localStorage.getItem(LS_NAME_COLOR)||'dynamic');
  const [nameGradient,setNameGradient]=useState<[string,string,string]>(()=>loadNameGradient());
  const [gradientDraft,setGradientDraft]=useState<[string,string,string]>(()=>loadNameGradient());
  const [nameDraft,setNameDraft]=useState(()=>localStorage.getItem(LS_USER_NAME)?.trim()||'');
  const nameInputRef=useRef<HTMLInputElement>(null);
  function openNameSettings(){
    setNameDraft(userName);
    switchTab('settings');
    setTimeout(()=>nameInputRef.current?.focus(),120);
  }

  function saveUserName(raw:string){
    const cleaned=raw.trim();
    const next=cleaned.toLowerCase()==='user'?'':cleaned;
    setUserName(next);
    setNameDraft(next);
    if(next)localStorage.setItem(LS_USER_NAME,next);
    else localStorage.removeItem(LS_USER_NAME);
    notify(next?`Hello, ${next}!`:'Name reset to User');
  }

  function updateNameColor(next:string){
    setNameColor(next);
    localStorage.setItem(LS_NAME_COLOR,next);
  }

  function updateNameGradientStop(index:0|1|2,hex:string){
    setGradientDraft(prev=>{
      const next:[string,string,string]=[...prev] as [string,string,string];
      next[index]=hex;
      return next;
    });
  }

  function commitGradient(stops:[string,string,string]=gradientDraft,label?:string){
    setNameGradient(stops);
    setGradientDraft(stops);
    localStorage.setItem(LS_NAME_GRADIENT,JSON.stringify(stops));
    updateNameColor('dynamic');
    notify(label?`${label} gradient set`:'Name gradient set');
  }

  const [clearConfirm,setClearConfirm]=useState(false);
  const [menuOpen,setMenuOpen]=useState(false);
  const [monthPickerOpen,setMonthPickerOpen]=useState(false);
  const [pickerYear,setPickerYear]=useState(()=>new Date().getFullYear());
  const [lockEnabled,setLockEnabled]=useState(()=>localStorage.getItem('bet-app-lock')==='1');
  const [lockOnBg,setLockOnBg]=useState(()=>localStorage.getItem('bet-app-lock-bg')!=='0');
  const [appLocked,setAppLocked]=useState(()=>localStorage.getItem('bet-app-lock')==='1');
  const [lockSupport,setLockSupport]=useState<MobileLockSupport>({available:false,hasBiometric:false,hasDeviceLock:false,mode:'web'});
  const [notifPerm,setNotifPerm]=useState<AppNotifPermission>(()=>typeof Notification==='undefined'?'unsupported':Notification.permission);
  const [exactAlarm,setExactAlarm]=useState<ExactAlarmStatus>('unsupported');
  const [dailyCheckIn,setDailyCheckIn]=useState(()=>localStorage.getItem('bet-daily-checkin')==='1');
  const [dailyCheckInTimes,setDailyCheckInTimes]=useState<string[]>(loadDailyCheckInTimes);
  const [editingReminderIdx,setEditingReminderIdx]=useState<number|null>(null);
  const [splash,setSplash]=useState<'show'|'zoom'|'done'>('done');
  const [splashRun,setSplashRun]=useState(0);
  const [homeRefreshKey,setHomeRefreshKey]=useState(0);
  const lastHomeTap=useRef(0);
  const swipeRef=useRef<{x:number;y:number;time:number;locked:'h'|'v'|null}|null>(null);
  const swipeWrapRef=useRef<HTMLDivElement>(null);
  const [flyAngle,setFlyAngle]=useState(()=>Math.round(Math.atan2(-0.6*window.innerHeight,1.24*window.innerWidth)*(180/Math.PI)));

  useEffect(()=>{
    if(splashRun===0)return;
    setSplash('show');
    const t1=setTimeout(()=>setSplash('zoom'),1450);
    const t2=setTimeout(()=>{
      setSplash('done');
      setHomeRefreshKey(k=>k+1);
    },1860);
    return()=>{clearTimeout(t1);clearTimeout(t2)};
  },[splashRun]);

  function switchTab(next:Tab){
    if(next===tab)return;
    const curIdx=TAB_ORDER.indexOf(tab);
    const nextIdx=TAB_ORDER.indexOf(next);
    setTabDir(nextIdx>=curIdx?'right':'left');
    setTab(next);
    if(window.scrollY>0)window.scrollTo(0,0);
  }

  function resetSwipeTransform(animate:boolean){
    const wrap=swipeWrapRef.current;
    if(!wrap)return;
    const prevTimer=Number(wrap.dataset.resetTimer||0);
    if(prevTimer){
      window.clearTimeout(prevTimer);
      delete wrap.dataset.resetTimer;
    }
    if(animate){
      wrap.style.transition='transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease';
      wrap.style.transform='translate3d(0, 0, 0)';
      wrap.style.opacity='1';
      wrap.style.willChange='auto';
      const id=window.setTimeout(()=>{
        wrap.style.transition='';
        wrap.style.transform='';
        wrap.style.opacity='';
        wrap.style.willChange='auto';
        delete wrap.dataset.resetTimer;
      },210);
      wrap.dataset.resetTimer=String(id);
    }else{
      wrap.style.transition='none';
      wrap.style.transform='';
      wrap.style.opacity='';
      wrap.style.willChange='auto';
    }
  }

  function canSwipeTab(target:EventTarget|null,root:HTMLElement,clientX:number){
    if(clientX<18||clientX>window.innerWidth-18)return false;
    if(sheet||addChooserOpen||homeWalletKind||menuOpen||monthPickerOpen||clearConfirm)return false;
    if(document.querySelector('[role="dialog"], .fixed.inset-0.z-50'))return false;
    let el=target as HTMLElement|null;
    while(el&&el!==root){
      const tag=el.tagName;
      if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||tag==='OPTION')return false;
      const ox=window.getComputedStyle(el).overflowX;
      if((ox==='auto'||ox==='scroll')&&el.scrollWidth>el.clientWidth+4)return false;
      el=el.parentElement;
    }
    return true;
  }

  function handleTabTouchStart(e:React.TouchEvent<HTMLDivElement>){
    if(e.touches.length!==1||!canSwipeTab(e.target,e.currentTarget,e.touches[0].clientX)){
      swipeRef.current=null;
      return;
    }
    const t=e.touches[0];
    swipeRef.current={x:t.clientX,y:t.clientY,time:Date.now(),locked:null};
  }

  function handleTabTouchMove(e:React.TouchEvent<HTMLDivElement>){
    const s=swipeRef.current;
    if(!s||e.touches.length!==1)return;
    const t=e.touches[0];
    const dx=t.clientX-s.x;
    const dy=t.clientY-s.y;
    if(!s.locked){
      if(Math.abs(dx)<8&&Math.abs(dy)<8)return;
      if(Math.abs(dy)>Math.abs(dx)){
        s.locked='v';
        return;
      }
      s.locked='h';
      if(swipeWrapRef.current){
        swipeWrapRef.current.style.willChange='transform, opacity';
      }
    }
    if(s.locked==='h'&&swipeWrapRef.current){
      const idx=SWIPE_TABS.indexOf(tab);
      const canGoNext=dx<0&&idx>=0&&idx<SWIPE_TABS.length-1;
      const canGoPrev=dx>0&&(idx>0||idx===-1);
      const factor=(canGoNext||canGoPrev)?0.32:0.08;
      const offset=Math.max(-64,Math.min(64,dx*factor));
      swipeWrapRef.current.style.transition='none';
      swipeWrapRef.current.style.transform=`translate3d(${offset.toFixed(1)}px, 0, 0)`;
      swipeWrapRef.current.style.opacity=(canGoNext||canGoPrev)?String((1-Math.min(0.18,Math.abs(offset)/260)).toFixed(3)):'1';
    }
  }

  function handleTabTouchEnd(e:React.TouchEvent<HTMLDivElement>){
    const s=swipeRef.current;
    swipeRef.current=null;
    if(!s||s.locked!=='h'||e.changedTouches.length===0){
      resetSwipeTransform(true);
      return;
    }
    const dx=e.changedTouches[0].clientX-s.x;
    const velocity=Math.abs(dx)/Math.max(1,Date.now()-s.time);
    const triggered=Math.abs(dx)>=48||(Math.abs(dx)>=24&&velocity>0.32);
    if(triggered){
      const idx=SWIPE_TABS.indexOf(tab);
      if(dx<0&&idx>=0&&idx<SWIPE_TABS.length-1){
        resetSwipeTransform(false);
        switchTab(SWIPE_TABS[idx+1]);
        return;
      }
      if(dx>0){
        if(idx>0){
          resetSwipeTransform(false);
          switchTab(SWIPE_TABS[idx-1]);
          return;
        }
        if(idx===-1){
          resetSwipeTransform(false);
          switchTab('home');
          return;
        }
      }
    }
    resetSwipeTransform(true);
  }
  function triggerBurst(label:string,sub?:string){
    const key=Date.now()+Math.random();
    setInsertBurst({key,label,sub});
    setFlashKey(k=>k+1);
  }
  function toggleTheme(e:React.MouseEvent<HTMLButtonElement>){
    const rect=e.currentTarget.getBoundingClientRect();
    const x=rect.left+rect.width/2;
    const y=rect.top+rect.height/2;
    const nextDark=!dark;
    const doc=document as Document&{startViewTransition?:(cb:()=>void)=>{ready:Promise<void>}};
    if(doc.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const endRadius=Math.hypot(Math.max(x,window.innerWidth-x),Math.max(y,window.innerHeight-y));
      const transition=doc.startViewTransition(()=>{
        document.documentElement.classList.toggle('dark',nextDark);
        setDark(nextDark);
      });
      transition.ready.then(()=>{
        document.documentElement.animate(
          {clipPath:[`circle(0px at ${x}px ${y}px)`,`circle(${endRadius}px at ${x}px ${y}px)`]},
          {duration:520,easing:'cubic-bezier(0.22, 1, 0.36, 1)',pseudoElement:'::view-transition-new(root)'}
        );
      }).catch(()=>{});
    }else{
      setThemeWave({key:Date.now(),x,y,toDark:nextDark});
      setDark(nextDark);
    }
  }
  function handleHomeTap(){
    const now=Date.now();
    if(now-lastHomeTap.current<360){
      lastHomeTap.current=0;
      switchTab('home');
      setStore(s=>setActiveMonth(ensureCurrentMonth(loadStore()||s),currentMonthKey()));
      setWalletVersion(v=>v+1);
      setHomeRefreshKey(k=>k+1);
      setFlashKey(k=>k+1);
      setFlyAngle(Math.round(Math.atan2(-0.6*window.innerHeight,1.24*window.innerWidth)*(180/Math.PI)));
      window.scrollTo({top:0,behavior:'smooth'});
      setSplashRun(n=>n+1);
      return;
    }
    lastHomeTap.current=now;
    switchTab('home');
  }
  const [kbInset,setKbInset]=useState<{bottom:number;maxH?:number}>({bottom:0});

  useEffect(()=>{
    if(!sheet){setKbInset({bottom:0});return}
    const vv=window.visualViewport;
    if(!vv)return;
    const update=()=>{
      const bottom=Math.max(0,Math.round(window.innerHeight-(vv.height+vv.offsetTop)));
      setKbInset({bottom,maxH:Math.round(vv.height-12)});
    };
    update();
    vv.addEventListener('resize',update);
    vv.addEventListener('scroll',update);
    return()=>{vv.removeEventListener('resize',update);vv.removeEventListener('scroll',update)};
  },[sheet]);

  useEffect(()=>{saveStore(store)},[store]);
  useEffect(()=>{document.documentElement.classList.toggle('dark',dark);localStorage.setItem('bet-dark',dark?'1':'0');void syncStatusBarTheme(dark)},[dark]);
  useEffect(()=>{const id=setInterval(()=>setStore(s=>ensureCurrentMonth(s)),60000);return()=>clearInterval(id)},[]);
  useEffect(()=>{if(!navigator.storage?.persist)return; navigator.storage.persist().catch(()=>{})},[]);
  useEffect(()=>{if(!undo)return;const t=setTimeout(()=>setUndo(null),5000);return()=>clearTimeout(t)},[undo]);
  useEffect(()=>{if(!insertBurst)return;const t=setTimeout(()=>setInsertBurst(null),1200);return()=>clearTimeout(t)},[insertBurst]);
  useEffect(()=>{if(!themeWave)return;const t=setTimeout(()=>setThemeWave(null),650);return()=>clearTimeout(t)},[themeWave]);
  useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'){if(menuOpen)setMenuOpen(false);else if(clearConfirm)setClearConfirm(false);else if(sheet)closeSheet()}};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)},[sheet,clearConfirm,menuOpen]);

  const backActionRef=useRef<()=>boolean>(()=>false);
  backActionRef.current=()=>{
    const ev=new CustomEvent('android-overlay-back',{cancelable:true});
    if(!window.dispatchEvent(ev))return true;
    if(clearConfirm){setClearConfirm(false);return true}
    if(homeWalletKind){setHomeWalletKind(null);return true}
    if(sheet){closeSheet();return true}
    if(addChooserOpen){setAddChooserOpen(false);return true}
    if(monthPickerOpen){setMonthPickerOpen(false);return true}
    if(menuOpen){setMenuOpen(false);return true}
    if(tab!=='home'){switchTab('home');return true}
    return false;
  };
  useEffect(()=>subscribeAndroidBackButton(()=>backActionRef.current()),[]);

  useEffect(()=>{
    const enabled=localStorage.getItem('bet-app-lock')==='1';
    void syncMobileLockConfig(enabled);
    void initNotificationChannel();
    void checkMobileLockSupport().then(sup=>{
      setLockSupport(sup);
      if(enabled&&isNativeMobile()&&!sup.available){
        setAppLocked(false);
      }
    });
    if(enabled){
      void getLaunchLockState().then(st=>{
        if(st.unlocked)setAppLocked(false);
      });
    }
    const unsubLock=subscribeMobileLockState(ev=>{
      if(ev.unlocked)setAppLocked(false);
    });
    const refreshPerm=()=>{
      void getAppNotifPermission().then(setNotifPerm);
      void checkExactAlarmSetting().then(setExactAlarm);
    };
    const onVis=()=>{if(!document.hidden)refreshPerm()};
    refreshPerm();
    window.addEventListener('notif-permission-updated',refreshPerm);
    document.addEventListener('visibilitychange',onVis);
    return()=>{
      unsubLock();
      window.removeEventListener('notif-permission-updated',refreshPerm);
      document.removeEventListener('visibilitychange',onVis);
    };
  },[]);

  useEffect(()=>{
    if(appLocked)return;
    const t=window.setTimeout(()=>{
      void ensureFirstOpenNotificationPrompt();
    },550);
    return()=>window.clearTimeout(t);
  },[appLocked]);

  useEffect(()=>{
    if(!lockEnabled||!lockOnBg)return;
    return subscribeAppBackgroundLock(()=>{
      setAppLocked(true);
    },2500);
  },[lockEnabled,lockOnBg]);

  async function toggleMobileLock(next:boolean){
    if(next){
      if(isNativeMobile()&&!lockSupport.available){
        notify('Set up a PIN, pattern, or fingerprint in Android Settings first','error');
        return;
      }
      const res=await authenticateWithMobileLock(
        'Enable Mobile Lock',
        'Verify your fingerprint or phone lock to protect Expense Tracker'
      );
      if(!res.unlocked){
        notify(res.cancelled?'Verification cancelled':'Could not verify mobile lock','error');
        return;
      }
      localStorage.setItem('bet-app-lock','1');
      void syncMobileLockConfig(true);
      setLockEnabled(true);
      notify('Mobile Lock enabled ✨');
    }else{
      const res=await authenticateWithMobileLock(
        'Disable Mobile Lock',
        'Confirm your fingerprint or phone lock to turn off App Lock'
      );
      if(!res.unlocked){
        notify(res.cancelled?'Verification cancelled':'Could not verify mobile lock','error');
        return;
      }
      localStorage.setItem('bet-app-lock','0');
      void syncMobileLockConfig(false);
      setLockEnabled(false);
      setAppLocked(false);
      notify('Mobile Lock disabled','info');
    }
  }

  async function handleEnableNotifications(){
    const res=await requestAppNotifPermission();
    setNotifPerm(res);
    if(res==='granted'){
      notify('Push notifications enabled ✨');
      await fireAppNotification(
        'Notifications Enabled ✨',
        'Expense Tracker will deliver smart alerts with logo and rich spend recaps.',
        {
          id:300002,
          summaryText:'Alerts Active',
          inboxList:[
            '• Task & bill due reminders',
            '• Over-budget warnings in ₹',
          ],
        }
      );
    }else if(res==='denied'){
      notify('Permission denied — enable Notifications in Android App Settings','error');
    }else{
      notify('Notifications are not supported on this device','error');
    }
  }

  async function toggleDailyCheckIn(next:boolean){
    if(next&&notifPerm!=='granted'){
      const perm=await requestAppNotifPermission();
      setNotifPerm(perm);
      if(perm!=='granted'){
        notify('Allow notifications first to enable daily check-ins','error');
        return;
      }
    }
    localStorage.setItem('bet-daily-checkin',next?'1':'0');
    setDailyCheckIn(next);
    if(isNativeMobile()){
      await scheduleDailyCheckInNotifications(next,dailyCheckInTimes);
    }
    const labels=dailyCheckInTimes.map(t=>parseDailyTime(t).label12h).join(', ');
    notify(next?`Daily check-in active (${labels})`:'Daily check-in alerts turned off','info');
  }

  async function saveDailyCheckInTimes(nextTimesRaw:string[],toastText?:string){
    const cleaned=normalizeDailyTimesList(nextTimesRaw);
    setDailyCheckInTimes(cleaned);
    localStorage.setItem('bet-daily-checkin-times',JSON.stringify(cleaned));
    localStorage.setItem('bet-daily-checkin-time',cleaned[0]);
    if(dailyCheckIn&&isNativeMobile()){
      await scheduleDailyCheckInNotifications(true,cleaned);
    }
    if(toastText)notify(toastText,dailyCheckIn?'success':'info');
  }

  async function updateDailyCheckInSlot(idx:number,nextRaw:string){
    if(!/^\d{1,2}:\d{2}$/.test((nextRaw||'').trim()))return;
    const parsed=parseDailyTime(nextRaw);
    const next=[...dailyCheckInTimes];
    next[idx]=parsed.normalized;
    await saveDailyCheckInTimes(
      next,
      dailyCheckIn
        ?`Reminder ${idx+1} updated to ${parsed.label12h} ✨`
        :`Reminder time set to ${parsed.label12h}`
    );
  }

  async function addDailyCheckInSlot(){
    if(dailyCheckInTimes.length>=MAX_DAILY_CHECKIN_SLOTS){
      notify(`Maximum ${MAX_DAILY_CHECKIN_SLOTS} daily reminders reached`,'info');
      return;
    }
    const suggestions=['09:00','13:00','18:00','20:30','21:30','22:00','08:00','15:00'];
    let chosen=suggestions.find(t=>!dailyCheckInTimes.includes(t));
    if(!chosen){
      const last=parseDailyTime(dailyCheckInTimes[dailyCheckInTimes.length-1]||'20:30');
      for(let step=1;step<=23;step++){
        const candidate=`${String((last.hour+step)%24).padStart(2,'0')}:${String(last.minute).padStart(2,'0')}`;
        if(!dailyCheckInTimes.includes(candidate)){
          chosen=candidate;
          break;
        }
      }
    }
    const next=[...dailyCheckInTimes,chosen||'09:00'];
    const parsed=parseDailyTime(chosen||'09:00');
    await saveDailyCheckInTimes(next,`Added daily reminder at ${parsed.label12h} — tap time to edit`);
  }

  async function removeDailyCheckInSlot(idx:number){
    if(dailyCheckInTimes.length<=1){
      notify('Keep at least 1 reminder time','info');
      return;
    }
    const next=dailyCheckInTimes.filter((_,i)=>i!==idx);
    await saveDailyCheckInTimes(next,'Reminder time removed');
  }

  async function handleEnableExactAlarms(){
    const status=await openExactAlarmSettings();
    setExactAlarm(status);
    if(status==='granted'){
      notify('Exact alarm timing enabled · zero delay ✨');
      if(dailyCheckIn&&isNativeMobile()){
        await scheduleDailyCheckInNotifications(true,dailyCheckInTimes);
      }
    }
  }

  async function sendTestBrandedNotification(){
    if(notifPerm!=='granted'){
      await handleEnableNotifications();
      return;
    }
    const todaySpend=todaysExpense(rows,today);
    const budgetLeft=remainingBudget(month.budget,rows);
    await fireAppNotification(
      `Expense Tracker · ${formatMonthLabel(month.monthKey)} 💳`,
      `Month spend ${formatINR(total)} · Today ${formatINR(todaySpend)}`,
      {
        id:300009,
        summaryText:'Smart Spend Alert',
        largeBody:`Monthly Daily Spend: ${formatINR(total)}\nToday: ${formatINR(todaySpend)}\nRemaining Budget: ${formatINR(budgetLeft)}`,
        inboxList:[
          `• Monthly spend: ${formatINR(total)}`,
          `• Today: ${formatINR(todaySpend)}`,
          `• Budget remaining: ${formatINR(budgetLeft)}`,
        ],
      }
    );
    notify('Sent cool branded notification!');
  }

  const month=getActiveMonth(store); const rows=month.rows;
  const today=todayISO();
  const total=monthlyTotal(rows);
  const budgetPct=month.budget>0?total/month.budget*100:0;
  const visibleColumns=store.schema.columns.filter(c=>!c.hidden);

  function prefillBatchDate(targetDate:string,columnId?:string){
    const existing=(store.months[targetDate.slice(0,7)]?.rows||[]).filter(r=>r.date===targetDate);
    const map:Record<string,number>={};
    for(const r of existing)map[r.columnId]=(map[r.columnId]||0)+r.amount;
    const next:Record<string,string>={};
    for(const [k,v] of Object.entries(map))if(v>0)next[k]=String(v);
    if(columnId&&!next[columnId]){
      const col=visibleColumns.find(c=>c.id===columnId);
      if(col?.defaultFare)next[col.id]=String(col.defaultFare);
    }
    const existingNote=existing.map(r=>r.note).filter(Boolean).pop()||'';
    setDraftDate(targetDate);
    setDraftAmounts(next);
    setDraftNote(existingNote);
  }
  function openSheet(row?:ExpenseRow,columnId?:string,date?:string){
    const defaultDate=date||(month.monthKey===currentMonthKey()?todayISO():`${month.monthKey}-01`);
    setEditing(row||null);
    setDraftAmount(row?String(row.amount):'');
    setDraftColumn(row?.columnId||columnId||visibleColumns[0]?.id||'');
    setFocusColumn(columnId||visibleColumns[0]?.id||'');
    if(row){
      setDraftDate(row.date);
      setDraftNote(row.note||'');
    }else{
      prefillBatchDate(defaultDate,columnId);
    }
    setSheet(true);
  }
  function closeSheet(){setSheet(false);setEditing(null)}
  function saveEntry(){
    const amount=Number(draftAmount); if(!draftDate||!draftColumn||!draftAmount||amount<=0){notify('Enter an amount above ₹0','error');return}
    if(draftDate>todayISO()&&Math.floor((new Date(draftDate).getTime()-new Date(todayISO()).getTime())/86400000)>1){notify('Date is more than one day in the future','error');return}
    if(draftDate>todayISO()&&new Date(draftDate).getTime()>new Date(todayISO()).getTime()) notify('Future date selected','info');
    if(amount>5000&&!confirm(`₹${amount.toLocaleString('en-IN')} is above ₹5,000. Save this entry?`))return;
    if(amount>1000000){notify('Amount is above the safe maximum','error');return}
    const row:ExpenseRow={id:editing?.id||uid(),date:draftDate,columnId:draftColumn,amount,note:draftNote.trim()||undefined,time:new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',hour12:false})};
    setStore(s=>upsertRow(s,row)); closeSheet(); notify(editing?'Entry updated':'Entry saved');
    triggerBurst(editing?`Updated ${formatINR(amount)}`:`+${formatINR(amount)}`,visibleColumns.find(c=>c.id===draftColumn)?.shortLabel||'Saved');
  }
  function saveBatch(){
    if(!draftDate){notify('Select a date','error');return}
    if(draftDate>todayISO()&&Math.floor((new Date(draftDate).getTime()-new Date(todayISO()).getTime())/86400000)>1){notify('Date is more than one day in the future','error');return}
    const entries=visibleColumns.map(c=>({columnId:c.id,amount:Number(draftAmounts[c.id])||0})).filter(e=>e.amount>0);
    if(!entries.length){notify('Enter at least one route amount above ₹0','error');return}
    if(entries.some(e=>e.amount>1000000)){notify('Amount is above the safe maximum','error');return}
    const batchTotal=entries.reduce((s,e)=>s+e.amount,0);
    if(batchTotal>5000&&!confirm(`Total ₹${batchTotal.toLocaleString('en-IN')} is above ₹5,000. Save these entries?`))return;
    if(draftDate>todayISO()&&new Date(draftDate).getTime()>new Date(todayISO()).getTime()) notify('Future date selected','info');
    const time=new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',hour12:false});
    const note=draftNote.trim()||undefined;
    const mKey=draftDate.slice(0,7);
    const prevRows=(store.months[mKey]?.rows||[]).filter(r=>r.date===draftDate);
    const created:ExpenseRow[]=entries.map((e,idx)=>({id:uid(),date:draftDate,columnId:e.columnId,amount:e.amount,note:idx===entries.length-1?note:undefined,time}));
    setStore(s=>{let next=s;for(const old of prevRows)next=deleteRow(next,old.id,mKey);for(const r of created)next=upsertRow(next,r);return next});
    closeSheet();
    notify(prevRows.length?`Updated ${created.length} ${created.length===1?'entry':'entries'}`:created.length===1?'Entry saved':`Saved ${created.length} entries`);
    triggerBurst(`+${formatINR(batchTotal)}`,`${created.length} ${created.length===1?'entry':'entries'} saved`);
    setUndo({label:prevRows.length?'Day entries updated':created.length===1?'Entry saved':`Saved ${created.length} entries`,action:()=>setStore(s=>{let next=s;for(const r of created)next=deleteRow(next,r.id,mKey);for(const old of prevRows)next=upsertRow(next,old);return next})});
  }
  function addQuick(columnId:string){
    const col=visibleColumns.find(c=>c.id===columnId); const amount=col?.defaultFare||0;
    if(amount>0){const row={id:uid(),date:today,columnId,amount,note:undefined};setStore(s=>upsertRow(s,row));notify(`Added ${formatINR(amount)}`,'success');triggerBurst(`+${formatINR(amount)}`,col?.shortLabel||col?.label);setUndo({label:`Added ${formatINR(amount)}`,action:()=>setStore(s=>deleteRow(s,row.id,row.date.slice(0,7)))})}else openSheet(undefined,columnId)
  }
  function repeatYesterday(){
    const d=new Date();d.setDate(d.getDate()-1);const yISO=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;const key=yISO.slice(0,7);const source=store.months[key]?.rows.filter(r=>r.date===yISO)||[];
    if(!source.length){notify('No entries found yesterday','info');return} const copies=source.map(r=>({...r,id:uid(),date:today,time:r.time}));setStore(s=>{let next=s;for(const r of copies)next=upsertRow(next,r);return next});notify(`Repeated ${copies.length} entries`,`success`);triggerBurst(`+${formatINR(copies.reduce((s,r)=>s+r.amount,0))}`,`Repeated ${copies.length} entries`);setUndo({label:`Repeated ${copies.length} entries`,action:()=>setStore(s=>{let next=s;for(const r of copies)next=deleteRow(next,r.id,today.slice(0,7));return next})})
  }
  function removeRow(row:ExpenseRow){const monthKey=row.date.slice(0,7);setStore(s=>deleteRow(s,row.id,monthKey));notify('Entry deleted','info');setUndo({label:'Entry restored',action:()=>setStore(s=>upsertRow(s,row))})}
  function clearMonthNow(){setClearConfirm(false);const snapshot=rows;setStore(s=>clearMonth(s,month.monthKey));notify('Month entries cleared','info');setUndo({label:'Entries restored',action:()=>setStore(s=>{let next=s;for(const r of snapshot)next=upsertRow(next,r);return next})})}
  function deleteMonth(key:string){if(key===currentMonthKey()){notify('Cannot delete the active month','error');return}const snapshot=store.months[key];setStore(s=>deleteHistoryMonth(s,key));notify('Month deleted','info');setUndo({label:'Month restored',action:()=>setStore(s=>({...s,months:{...s.months,[key]:snapshot}}))})}

  function saveHomeWalletEntry(entry:SalaryEntry){
    const cur=loadSalaryStore();
    const mKey=entry.date.slice(0,7);
    const prevKeys=Object.keys(cur.months).filter(k=>k<mKey).sort().reverse();
    const fallbackSalary=prevKeys.length?cur.months[prevKeys[0]]?.salary||0:0;
    const fallbackGoal=prevKeys.length?cur.months[prevKeys[0]]?.savingsGoal||0:0;
    const targetMonth=cur.months[mKey]||{salary:fallbackSalary,savingsGoal:fallbackGoal,entries:[]};
    const next={...cur,months:{...cur.months,[mKey]:{...targetMonth,entries:[...targetMonth.entries,entry]}}};
    try{localStorage.setItem(WALLET_LS_KEY,JSON.stringify(next))}catch{/* ignore quota */}
    setHomeWalletKind(null);
    setWalletVersion(v=>v+1);
    setFlashKey(k=>k+1);
    const label=entry.kind==='expense'?'Wallet expense saved':entry.kind==='saving'?'Saving added':entry.kind==='income'?'Income added':'Family contribution saved';
    notify(label);
    const sign=entry.kind==='expense'||entry.kind==='family'?'-':entry.kind==='income'?'+':'';
    triggerBurst(`${sign}${formatINR(entry.amount)}`,entry.category);
  }
  function addHomeWalletCategory(kind:EntryKind,name:string){
    const cur=loadSalaryStore();
    if(cur.categories[kind].some(c=>c.toLowerCase()===name.toLowerCase()))return;
    const next={...cur,categories:{...cur.categories,[kind]:[...cur.categories[kind],name]}};
    try{localStorage.setItem(WALLET_LS_KEY,JSON.stringify(next))}catch{/* ignore */}
    setWalletVersion(v=>v+1);
    notify(`Category "${name}" added`);
  }
  function deleteHomeWalletCategory(kind:EntryKind,name:string){
    const cur=loadSalaryStore();
    if(cur.categories[kind].length<=1)return;
    const next={...cur,categories:{...cur.categories,[kind]:cur.categories[kind].filter(c=>c!==name)}};
    try{localStorage.setItem(WALLET_LS_KEY,JSON.stringify(next))}catch{/* ignore */}
    setWalletVersion(v=>v+1);
  }
  function addHomeWalletAccount(name:string):boolean{
    const cur=loadSalaryStore();
    if(cur.accounts.some(a=>a.toLowerCase()===name.toLowerCase())){notify('Account already exists','error');return false}
    const next={...cur,accounts:[...cur.accounts,name]};
    try{localStorage.setItem(WALLET_LS_KEY,JSON.stringify(next))}catch{/* ignore */}
    setWalletVersion(v=>v+1);
    notify(`Account "${name}" added`);
    return true;
  }

  return <div className={`relative flex flex-col overflow-x-clip ${tab==='home'?'h-[100dvh] overflow-hidden overscroll-none':'min-h-[100dvh] pb-32'} ${bgStyle==='classic'?'bg-aurora-classic':'bg-aurora'} text-slate-900 dark:text-slate-100`}>
    {splash!=='done'&&<div key={splashRun} onClick={()=>{setSplash('done');setHomeRefreshKey(k=>k+1)}} role="presentation" className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden select-none cursor-pointer bg-[#f4f7ff] dark:bg-black ${splash==='zoom'?'k-exit pointer-events-none':''}`}>
      {/* Full-screen sweeping flight trail (exact -12vw,78vh -> 112vw,18vh path) */}
      <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="pointer-events-none fixed inset-0 w-full h-full">
        <defs>
          <linearGradient id="trailGrad" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#4f46e5" stopOpacity="0"/>
            <stop offset="35%" stopColor="#06b6d4" stopOpacity="0.9"/>
            <stop offset="75%" stopColor="#38bdf8"/>
            <stop offset="100%" stopColor="#10b981"/>
          </linearGradient>
        </defs>
        <path d="M -120 780 L 1120 180" fill="none" stroke="url(#trailGrad)" strokeWidth="14" strokeOpacity="0.24" strokeLinecap="round" className="k-trail"/>
        <path d="M -120 780 L 1120 180" fill="none" stroke="url(#trailGrad)" strokeWidth="5" strokeDasharray="16 14" strokeLinecap="round" className="k-trail"/>
      </svg>

      {/* Full-screen flying paper arrow + larger wake + birds */}
      <div className="pointer-events-none fixed inset-0">
        <div style={{'--fly-angle':`${flyAngle}deg`} as React.CSSProperties} className="k-arrow absolute left-0 top-0 -ml-12 -mt-8 flex items-center">
          {/* Larger trailing speed wake behind the arrow */}
          <svg viewBox="0 0 140 56" className="k-wake -mr-6 w-36 h-14 overflow-visible">
            <defs>
              <linearGradient id="wakeG" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#06b6d4" stopOpacity="0"/>
                <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.85"/>
              </linearGradient>
            </defs>
            <path d="M 10 18 L 136 22" stroke="url(#wakeG)" strokeWidth="3.5" strokeLinecap="round"/>
            <path d="M 0 28 L 140 28" stroke="url(#wakeG)" strokeWidth="5" strokeLinecap="round"/>
            <path d="M 18 38 L 136 34" stroke="url(#wakeG)" strokeWidth="3" strokeLinecap="round"/>
          </svg>
          {/* Large 3D Paper Arrow aligned straight +X */}
          <svg viewBox="0 0 88 58" className="w-24 h-16 overflow-visible drop-shadow-[0_0_22px_rgba(6,182,212,0.7)]">
            <path d="M 4 8 L 84 29 L 18 29 Z" fill="#38bdf8"/>
            <path d="M 18 29 L 84 29 L 12 42 Z" fill="#06b6d4"/>
            <path d="M 12 42 L 84 29 L 4 50 Z" fill="#4f46e5"/>
            <path d="M 48 29 L 84 29 L 44 22 Z" fill="#ecfeff" opacity="0.7"/>
          </svg>
        </div>

        <svg viewBox="0 0 32 16" className="k-bird-1 absolute left-0 top-0 w-9 h-4.5 overflow-visible">
          <path d="M 2 10 Q 9 2 16 8 Q 23 2 30 10" fill="none" stroke="#06b6d4" strokeWidth="2.8" strokeLinecap="round" className="k-wing"/>
        </svg>
        <svg viewBox="0 0 32 16" className="k-bird-2 absolute left-0 top-0 w-7 h-3.5 overflow-visible">
          <path d="M 2 10 Q 9 2 16 8 Q 23 2 30 10" fill="none" stroke="#38bdf8" strokeWidth="2.6" strokeLinecap="round" className="k-wing"/>
        </svg>
        <svg viewBox="0 0 32 16" className="k-bird-3 absolute left-0 top-0 w-8 h-4 overflow-visible">
          <path d="M 2 10 Q 9 2 16 8 Q 23 2 30 10" fill="none" stroke="#10b981" strokeWidth="2.6" strokeLinecap="round" className="k-wing"/>
        </svg>

        {/* Ambient floating dots spread across the entire screen */}
        <span style={{left:'12%',top:'18%','--d':'0.1s'} as React.CSSProperties} className="k-spark absolute w-3 h-3 rounded-full bg-cyan-400/80"/>
        <span style={{left:'82%',top:'22%','--d':'0.22s'} as React.CSSProperties} className="k-spark absolute w-3.5 h-3.5 rounded-lg rotate-12 border-2 border-indigo-400/70"/>
        <span style={{left:'18%',top:'74%','--d':'0.28s'} as React.CSSProperties} className="k-spark absolute w-3.5 h-3.5 rounded-lg -rotate-12 border-2 border-cyan-400/70"/>
        <span style={{left:'78%',top:'76%','--d':'0.18s'} as React.CSSProperties} className="k-spark absolute w-3 h-3 rounded-full bg-emerald-400/80"/>
        <span style={{left:'50%',top:'14%','--d':'0.35s'} as React.CSSProperties} className="k-spark absolute w-2.5 h-2.5 rounded-full bg-sky-400/80"/>
        <span style={{left:'88%',top:'52%','--d':'0.4s'} as React.CSSProperties} className="k-spark absolute w-2.5 h-2.5 rounded-full bg-cyan-400/80"/>
        <span style={{left:'10%',top:'46%','--d':'0.32s'} as React.CSSProperties} className="k-spark absolute w-3 h-3 rounded-full bg-indigo-400/75"/>
      </div>

      {/* Crisp centered brand letters tailored to Expense & Wallet Tracker */}
      <div className="relative flex flex-col items-center">
        <div className="flex items-center gap-2 mb-2">
          <span style={{'--d':'0.12s'} as React.CSSProperties} className="k-dot w-2.5 h-2.5 rounded-full bg-indigo-500"/>
          <span style={{'--d':'0.22s'} as React.CSSProperties} className="k-dot w-3 h-3 rounded-full bg-cyan-400"/>
          <span style={{'--d':'0.32s'} as React.CSSProperties} className="k-dot w-2.5 h-2.5 rounded-full bg-emerald-400"/>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-baseline text-2xl sm:text-3xl font-black tracking-tight">
            {[
              {ch:'E',c:'text-indigo-600 dark:text-indigo-400',d:'0.08s'},
              {ch:'x',c:'text-indigo-500 dark:text-sky-400',d:'0.13s'},
              {ch:'p',c:'text-sky-500 dark:text-sky-300',d:'0.18s'},
              {ch:'e',c:'text-cyan-500 dark:text-cyan-400',d:'0.23s'},
              {ch:'n',c:'text-cyan-600 dark:text-cyan-300',d:'0.28s'},
              {ch:'s',c:'text-teal-500 dark:text-teal-400',d:'0.33s'},
              {ch:'e',c:'text-emerald-500 dark:text-emerald-400',d:'0.38s'},
            ].map((item,idx)=>(
              <span key={idx} style={{'--d':item.d} as React.CSSProperties} className={`k-letter ${item.c}`}>{item.ch}</span>
            ))}
          </div>
          <span style={{'--d':'0.44s'} as React.CSSProperties} className="k-dot inline-flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-500 text-white text-base font-black shadow-lg shadow-cyan-500/30">
            ₹
          </span>
        </div>

        <div className="flex items-baseline text-sm font-bold tracking-[0.22em] uppercase mt-1">
          {'TRACKER'.split('').map((ch,idx)=>(
            <span key={idx} style={{'--d':`${0.42+idx*0.04}s`} as React.CSSProperties} className="k-letter text-slate-700 dark:text-zinc-200">{ch}</span>
          ))}
        </div>

        <p style={{'--d':'0.72s'} as React.CSSProperties} className="k-dot mt-2 text-[11px] font-semibold tracking-widest uppercase text-slate-500 dark:text-cyan-400/80">
          Daily Spend · Wallet · Savings
        </p>
      </div>
    </div>}
    {bgStyle==='classic'?<FloatingShapes/>:<DnaWaveBackground/>}
    <header className="sticky top-0 z-30 h-12 bg-white/75 dark:bg-[#050a18]/75 backdrop-blur-xl border-b border-blue-200/75 dark:border-blue-400/20 shadow-[0_2px_14px_rgba(29,78,216,0.08)] dark:shadow-[0_4px_20px_rgba(0,0,0,0.7)] flex items-center px-3 gap-2">
      <button
        key={month.monthKey}
        type="button"
        onClick={()=>{setPickerYear(Number(month.monthKey.slice(0,4))||new Date().getFullYear());setMonthPickerOpen(o=>!o);setMenuOpen(false)}}
        aria-expanded={monthPickerOpen}
        aria-label="Select month"
        className="animate-pop-in mr-auto group flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-gradient-to-r from-blue-50/90 via-sky-50/85 to-white/90 dark:from-blue-500/15 dark:via-sky-500/10 dark:to-white/5 border border-blue-200/80 dark:border-blue-400/25 shadow-sm hover:border-blue-400/70 dark:hover:border-sky-400/45 active:scale-95 transition-all"
      >
        <span className="w-6 h-6 rounded-full bg-gradient-to-br from-blue-600 to-sky-500 text-white flex items-center justify-center shadow-sm shadow-blue-500/30">
          <CalendarDays size={12} strokeWidth={2.2}/>
        </span>
        <span className="text-left leading-tight">
          <span className="flex items-center gap-1 text-[13px] font-bold text-slate-900 dark:text-white">
            {formatMonthLabel(month.monthKey)}
            <ChevronDown size={13} className={`text-blue-600 dark:text-sky-400 transition-transform duration-200 ${monthPickerOpen?'rotate-180':'rotate-0'}`}/>
          </span>
          <span className="block text-[9.5px] font-medium text-slate-500 dark:text-slate-300">
            {new Date().toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'})}
          </span>
        </span>
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={dark}
        aria-label="Toggle dark mode"
        onClick={toggleTheme}
        className={`relative inline-flex h-7 w-14 shrink-0 items-center rounded-full border p-0.5 transition-all duration-500 active:scale-95 overflow-hidden shadow-inner ${
          dark
            ? 'border-cyan-500/35 bg-gradient-to-r from-[#04060c] via-[#0a1326] to-[#0f172a]'
            : 'border-sky-300/80 bg-gradient-to-r from-sky-400 via-sky-300 to-cyan-200'
        }`}
      >
        {/* Night twinkling stars */}
        <span className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${dark?'opacity-100':'opacity-0'}`}>
          <span className="animate-twinkle absolute left-2 top-1.5 w-1 h-1 rounded-full bg-white"/>
          <span className="animate-twinkle absolute left-4.5 top-3.5 w-1.5 h-1.5 rounded-full bg-cyan-300" style={{animationDelay:'0.6s'}}/>
          <span className="animate-twinkle absolute left-3 top-4.5 w-0.5 h-0.5 rounded-full bg-sky-200" style={{animationDelay:'1.1s'}}/>
        </span>
        {/* Day drifting clouds */}
        <span className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${dark?'opacity-0':'opacity-100'}`}>
          <span className="animate-cloud absolute right-1.5 top-1.5 w-4 h-2 rounded-full bg-white/90"/>
          <span className="animate-cloud absolute right-3.5 top-3.5 w-3 h-1.5 rounded-full bg-white/75" style={{animationDelay:'0.5s'}}/>
        </span>
        {/* Sliding Sun / Moon orb */}
        <span
          className={`relative z-10 flex h-5.5 w-5.5 items-center justify-center rounded-full shadow-md transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            dark
              ? 'translate-x-7 bg-gradient-to-br from-slate-100 to-cyan-200 shadow-cyan-400/40 rotate-[360deg]'
              : 'translate-x-0 bg-gradient-to-br from-amber-300 to-amber-500 shadow-amber-400/60 rotate-0'
          }`}
          style={{height:'22px',width:'22px'}}
        >
          {dark ? (
            <span className="relative w-full h-full rounded-full overflow-hidden">
              <span className="absolute right-1 top-1 w-1.5 h-1.5 rounded-full bg-slate-300/80"/>
              <span className="absolute left-1.5 bottom-1.5 w-1 h-1 rounded-full bg-slate-300/70"/>
            </span>
          ) : (
            <Sun size={13} className="text-amber-50 drop-shadow-sm"/>
          )}
        </span>
      </button>
      <button className="icon-btn relative" aria-label="Open menu" aria-expanded={menuOpen} onClick={()=>{setMenuOpen(o=>!o);setMonthPickerOpen(false)}}>
        <span className={`inline-flex transition-transform duration-200 ${menuOpen?'rotate-90':'rotate-0'}`}>{menuOpen?<X size={18}/>:<Menu size={18}/>}</span>
        {!menuOpen&&dueTodoCount>0&&<span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 animate-pulse"/>}
      </button>
    </header>
    {monthPickerOpen&&(()=>{
      const walletStore=loadSalaryStore();
      const curMk=currentMonthKey();
      const curYear=Number(curMk.slice(0,4));
      const yearSet=new Set<number>([curYear]);
      Object.entries(store.months).forEach(([k,m])=>{if((m?.rows?.length??0)>0){const y=Number(k.slice(0,4));if(y<=curYear)yearSet.add(y)}});
      Object.entries(walletStore.months).forEach(([k,m])=>{if((m?.entries?.length??0)>0){const y=Number(k.slice(0,4));if(y<=curYear)yearSet.add(y)}});
      const availableYears=Array.from(yearSet).sort((a,b)=>a-b);
      const effectiveYear=availableYears.includes(pickerYear)?pickerYear:curYear;
      const yearIdx=availableYears.indexOf(effectiveYear);
      return <div className="fixed inset-0 z-40" onClick={()=>setMonthPickerOpen(false)}>
        <div onClick={e=>e.stopPropagation()} className="animate-pop-in absolute left-3 top-14 w-72 rounded-2xl border border-blue-200/80 dark:border-blue-400/25 bg-white/95 dark:bg-[#070c18]/95 backdrop-blur-xl shadow-2xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            {availableYears.length>1?(
              <div className="inline-flex items-center gap-1 rounded-full bg-blue-50/90 dark:bg-white/5 border border-blue-200/70 dark:border-white/10 p-0.5">
                <button type="button" disabled={yearIdx<=0} aria-label="Previous year" onClick={()=>setPickerYear(availableYears[yearIdx-1])} className="w-7 h-7 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/10 active:scale-90 disabled:opacity-30 disabled:pointer-events-none transition"><ChevronLeft size={14}/></button>
                <span className="px-2 text-xs font-bold text-slate-900 dark:text-white tabular-nums">{effectiveYear}</span>
                <button type="button" disabled={yearIdx>=availableYears.length-1} aria-label="Next year" onClick={()=>setPickerYear(availableYears[yearIdx+1])} className="w-7 h-7 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/10 active:scale-90 disabled:opacity-30 disabled:pointer-events-none transition"><ChevronRight size={14}/></button>
              </div>
            ):(
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-blue-50/90 dark:bg-white/5 border border-blue-200/70 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-white tabular-nums">{effectiveYear}</span>
            )}
            {month.monthKey!==curMk&&(
              <button type="button" onClick={()=>{setStore(s=>setActiveMonth(s,curMk));setMonthPickerOpen(false)}} className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-sky-500/15 text-blue-700 dark:text-sky-300 border border-blue-200/70 dark:border-sky-400/25 hover:bg-blue-100 active:scale-95 transition">
                Today
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {MONTH_NAMES.map((name,idx)=>{
              const mk=`${effectiveYear}-${String(idx+1).padStart(2,'0')}`;
              const isSelected=mk===month.monthKey;
              const isCurrent=mk===curMk;
              const hasData=(store.months[mk]?.rows?.length??0)>0||(walletStore.months[mk]?.entries?.length??0)>0;
              const isDisabled=mk>curMk||(effectiveYear!==curYear&&!hasData);
              return (
                <button
                  key={mk}
                  type="button"
                  disabled={isDisabled}
                  onClick={()=>{if(isDisabled)return;setStore(s=>setActiveMonth(s,mk));setMonthPickerOpen(false)}}
                  className={`relative py-2 rounded-xl text-xs font-semibold transition-all flex flex-col items-center justify-center gap-0.5 ${
                    isDisabled
                      ?'text-slate-400 dark:text-slate-600 opacity-40 cursor-not-allowed'
                      :isSelected
                        ?'bg-gradient-to-br from-blue-600 via-blue-500 to-sky-400 text-white shadow-md shadow-blue-500/30 active:scale-95'
                        :isCurrent
                          ?'bg-blue-50/80 dark:bg-sky-500/15 text-blue-700 dark:text-sky-300 ring-1 ring-blue-400/60 dark:ring-sky-400/40 active:scale-95'
                          :'text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-white/10 active:scale-95'
                  }`}
                >
                  <span>{name.slice(0,3)}</span>
                  <span className={`w-1 h-1 rounded-full ${hasData?(isSelected?'bg-white':'bg-blue-500 dark:bg-sky-400'):'bg-transparent'}`}/>
                </button>
              );
            })}
          </div>
        </div>
      </div>;
    })()}
    {menuOpen&&<div className="fixed inset-0 z-40" onClick={()=>setMenuOpen(false)}>
      <div onClick={e=>e.stopPropagation()} className="animate-menu-in absolute right-3 top-14 w-56 rounded-2xl border border-blue-200/80 dark:border-blue-400/20 bg-white/95 dark:bg-[#070c18]/95 backdrop-blur-xl shadow-xl p-1.5 space-y-1">
        <button onClick={()=>{switchTab('history');setMenuOpen(false)}} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${tab==='history'?'bg-blue-50 text-blue-700 dark:bg-sky-500/20 dark:text-sky-300':'text-slate-700 dark:text-slate-200 hover:bg-blue-50/60 dark:hover:bg-white/10'}`}>
          <History size={16} className="text-sky-500"/><span>History</span>
        </button>
        <button onClick={()=>{switchTab('todos');setMenuOpen(false)}} className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${tab==='todos'?'bg-blue-50 text-blue-700 dark:bg-sky-500/20 dark:text-sky-300':'text-slate-700 dark:text-slate-200 hover:bg-blue-50/60 dark:hover:bg-white/10'}`}>
          <span className="flex items-center gap-2.5"><CheckSquare size={16} className="text-emerald-500"/><span>Tasks &amp; Reminders</span></span>
          {dueTodoCount>0&&<span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">{dueTodoCount}</span>}
        </button>
        <div className="border-t border-blue-100/80 dark:border-white/10 my-1"/>
        <button onClick={()=>{switchTab('settings');setMenuOpen(false)}} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${tab==='settings'?'bg-blue-50 text-blue-700 dark:bg-sky-500/20 dark:text-sky-300':'text-slate-700 dark:text-slate-200 hover:bg-blue-50/60 dark:hover:bg-white/10'}`}>
          <Settings size={16} className="text-slate-600 dark:text-slate-300"/><span>Settings</span>
        </button>
      </div>
    </div>}

    <div className={tab==='home'?'flex-1 min-h-0 w-full min-w-0 overflow-hidden flex flex-col':'flex-1 w-full min-w-0 overflow-x-clip flex flex-col'}>
    <div
      ref={swipeWrapRef}
      onTouchStart={handleTabTouchStart}
      onTouchMove={handleTabTouchMove}
      onTouchEnd={handleTabTouchEnd}
      onTouchCancel={()=>{swipeRef.current=null;resetSwipeTransform(true)}}
      className={tab==='home'?'flex-1 min-h-0 w-full min-w-0 overflow-hidden flex flex-col touch-pan-y':'flex-1 w-full min-w-0 flex flex-col touch-pan-y'}
    >
    {tab==='home'&&<main key={`home-${month.monthKey}-${homeRefreshKey}`} className={`${tabDir==='right'?'animate-tab-right':'animate-tab-left'} relative flex-1 min-h-0 overflow-hidden w-full min-w-0 max-w-lg mx-auto px-3 sm:px-4 pt-1.5 pb-[calc(118px+env(safe-area-inset-bottom))] flex flex-col gap-1.5`}>
      <HomeDashboard
        month={month}
        storeMonths={store.months}
        total={total}
        budgetPct={budgetPct}
        dueTodoCount={dueTodoCount}
        visibleColumns={visibleColumns}
        flashKey={flashKey}
        walletVersion={walletVersion}
        onNavigate={switchTab}
        userName={userName}
        nameColor={nameColor}
        nameGradient={nameGradient}
        onEditName={openNameSettings}
        onQuickAdd={()=>openSheet()}
        onQuickAddForDate={date=>openSheet(undefined,undefined,date)}
        onBackToday={()=>setStore(s=>setActiveMonth(s,currentMonthKey()))}
      />
    </main>}

    {tab==='expenses'&&<main key={`expenses-${month.monthKey}`} className={`${tabDir==='right'?'animate-tab-right':'animate-tab-left'} relative w-full min-w-0 max-w-lg mx-auto px-3 sm:px-4 pt-3 pb-4 space-y-3`}>
      {month.monthKey!==currentMonthKey()&&<div className="flex justify-end text-xs"><button onClick={()=>setStore(s=>setActiveMonth(s,currentMonthKey()))} className="glass-pill text-[11px] font-semibold text-blue-700 dark:text-sky-300">Back to today</button></div>}
      <DailyExpenseTracker
        store={store}
        month={month}
        visibleColumns={visibleColumns}
        flashKey={flashKey}
        onSetBudget={v=>setStore(s=>setBudget(s,v))}
        onQuickAdd={addQuick}
        onOpenSheet={openSheet}
        onRemoveRow={removeRow}
        onRepeatYesterday={repeatYesterday}
        onExportCSV={()=>exportMonthCSV(month,store.schema)}
        onOpenSettings={()=>switchTab('settings')}
        onClearMonth={()=>setClearConfirm(true)}
        notify={notify}
      />
    </main>}

    {tab==='history'&&<main key={`history-${month.monthKey}`} className={`${tabDir==='right'?'animate-tab-right':'animate-tab-left'} relative w-full min-w-0 max-w-xl mx-auto px-3 py-3 space-y-3`}><ExpenseHistory store={store} month={month} onSelectMonth={key=>setStore(s=>setActiveMonth(s,key))} onDeleteMonth={deleteMonth} onEditRow={openSheet} onDeleteRow={removeRow} onExportCSV={()=>exportMonthCSV(month,store.schema)}/></main>}

    {tab==='stats'&&<main key={`stats-${month.monthKey}`} className={`${tabDir==='right'?'animate-tab-right':'animate-tab-left'} relative w-full min-w-0 max-w-xl mx-auto px-3 py-3`}><ExpenseStats store={store} month={month}/></main>}

    {tab==='salary'&&<main key={`salary-${month.monthKey}`} className={`${tabDir==='right'?'animate-tab-right':'animate-tab-left'} relative w-full min-w-0 max-w-lg mx-auto px-3 sm:px-4 pt-3 pb-4 space-y-3`}>{month.monthKey!==currentMonthKey()&&<div className="flex justify-end text-xs"><button onClick={()=>setStore(s=>setActiveMonth(s,currentMonthKey()))} className="glass-pill text-[11px] font-semibold text-blue-700 dark:text-sky-300">Back to today</button></div>}<SalaryTracker monthKey={month.monthKey} notify={notify} onInsert={triggerBurst}/></main>}

    {tab==='todos'&&<main key="todos" className={`${tabDir==='right'?'animate-tab-right':'animate-tab-left'} relative w-full min-w-0 max-w-xl mx-auto px-3 py-3`}><TodoReminder notify={notify} onInsert={triggerBurst}/></main>}

    {tab==='settings'&&<main key="settings" className={`${tabDir==='right'?'animate-tab-right':'animate-tab-left'} relative w-full min-w-0 max-w-xl mx-auto px-3 py-3 space-y-3`}><div><h2 className="glass-pill text-xs font-bold">Settings</h2></div>
      <section className="panel space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <b className="block text-xs text-slate-900 dark:text-white">Your name</b>
            <span className="block text-[11px] text-slate-600 dark:text-slate-300">Shown on Home card greeting</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-xl bg-gradient-to-br from-[#132f6b] via-blue-700 to-sky-500 px-2.5 py-1 text-xs font-extrabold shadow-sm">
              <span {...getNameColorProps(nameColor,nameColor==='dynamic'?gradientDraft:nameGradient)}>Hi {userName||'User'}</span>
            </span>
            {userName&&<button type="button" onClick={()=>saveUserName('')} className="text-[11px] font-semibold text-rose-500 dark:text-red-400 hover:underline">Reset</button>}
          </div>
        </div>
        <form onSubmit={e=>{e.preventDefault();saveUserName(nameDraft)}} className="flex items-center gap-2">
          <input
            ref={nameInputRef}
            type="text"
            maxLength={36}
            value={nameDraft}
            onChange={e=>setNameDraft(e.target.value)}
            placeholder="Enter your name (default: User)"
            className="input-base flex-1 py-1.5 text-sm"
          />
          <button type="submit" className="shrink-0 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white text-xs font-semibold shadow-sm active:scale-95 transition">
            {userName?'Update':'Save'}
          </button>
        </form>
        <div className="pt-2 border-t border-blue-100/80 dark:border-white/10 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Name color</span>
            <span className="text-slate-500 dark:text-slate-400">
              {nameColor==='dynamic'
                ?'3-Stop Gradient'
                :NAME_COLOR_PRESETS.find(p=>p.id===nameColor)?.label||`Custom (${nameColor.toUpperCase()})`}
            </span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              aria-pressed={nameColor==='dynamic'}
              onClick={()=>{updateNameColor('dynamic');notify('3-stop gradient enabled','info')}}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition active:scale-95 ${
                nameColor==='dynamic'
                  ?'border-blue-500 bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-sm'
                  :'border-blue-200/75 dark:border-white/15 bg-white/80 dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:bg-blue-50'
              }`}
            >
              <Sparkles size={11}/>
              <span>Gradient</span>
            </button>
            {NAME_COLOR_PRESETS.map(p=>{
              const active=nameColor===p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  title={p.label}
                  aria-label={p.label}
                  aria-pressed={active}
                  onClick={()=>{updateNameColor(p.id);notify(`${p.label} name color selected`,'info')}}
                  style={{backgroundColor:p.hex}}
                  className={`w-7 h-7 rounded-full border border-slate-300/80 dark:border-white/30 flex items-center justify-center transition active:scale-90 ${active?'ring-2 ring-blue-600 dark:ring-sky-400 ring-offset-2 ring-offset-white dark:ring-offset-[#070c18] scale-105':'hover:scale-105'}`}
                >
                  {active&&<Check size={12} className="text-slate-900" strokeWidth={2.8}/>}
                </button>
              );
            })}
            <label
              title="Pick any custom solid color"
              className={`relative w-7 h-7 rounded-full cursor-pointer border border-slate-300/80 dark:border-white/30 flex items-center justify-center transition active:scale-90 ${
                nameColor.startsWith('#')
                  ?'ring-2 ring-blue-600 dark:ring-sky-400 ring-offset-2 ring-offset-white dark:ring-offset-[#070c18] scale-105'
                  :'hover:scale-105'
              }`}
              style={{background:nameColor.startsWith('#')?nameColor:'conic-gradient(from 0deg,#ef4444,#f59e0b,#10b981,#06b6d4,#6366f1,#ec4899,#ef4444)'}}
            >
              <input
                type="color"
                aria-label="Custom universal solid name color"
                value={nameColor.startsWith('#')?nameColor:'#7dd3fc'}
                onChange={e=>updateNameColor(e.target.value)}
                className="sr-only"
              />
              {nameColor.startsWith('#')&&<Check size={12} className="text-slate-900 drop-shadow-[0_0_2px_#fff]" strokeWidth={2.8}/>}
            </label>
          </div>
          {nameColor==='dynamic'&&(()=>{
            const gradientDirty=
              gradientDraft[0].toLowerCase()!==nameGradient[0].toLowerCase()||
              gradientDraft[1].toLowerCase()!==nameGradient[1].toLowerCase()||
              gradientDraft[2].toLowerCase()!==nameGradient[2].toLowerCase();
            return (
              <div className="animate-accordion mt-2 rounded-2xl border border-blue-200/75 dark:border-white/10 bg-blue-50/55 dark:bg-white/[0.04] p-2.5 space-y-2.5">
                <div
                  aria-hidden="true"
                  className="h-2.5 w-full rounded-full border border-white/60 dark:border-white/15 shadow-inner"
                  style={{background:`linear-gradient(90deg, ${gradientDraft[0]} 0%, ${gradientDraft[1]} 50%, ${gradientDraft[2]} 100%)`}}
                />
                <div className="grid grid-cols-3 gap-2">
                  {(['Start','Middle','End'] as const).map((stopLabel,idx)=>{
                    const stopIdx=idx as 0|1|2;
                    const hex=gradientDraft[stopIdx];
                    return (
                      <label key={stopLabel} className="cursor-pointer rounded-xl border border-blue-200/80 dark:border-white/15 bg-white/85 dark:bg-[#0b1222]/85 px-2 py-1.5 flex items-center gap-2 hover:border-blue-400 transition">
                        <span
                          className="w-5 h-5 rounded-lg border border-slate-300/80 dark:border-white/25 shrink-0 shadow-sm"
                          style={{backgroundColor:hex}}
                        />
                        <span className="min-w-0">
                          <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 leading-none">{stopLabel}</span>
                          <span className="mt-0.5 block text-[10px] font-bold uppercase text-slate-800 dark:text-slate-100 tabular-nums truncate">{hex}</span>
                        </span>
                        <input
                          type="color"
                          aria-label={`${stopLabel} gradient color`}
                          value={hex}
                          onChange={e=>updateNameGradientStop(stopIdx,e.target.value)}
                          className="sr-only"
                        />
                      </label>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {GRADIENT_PRESETS.map(gp=>{
                      const active=gp.stops[0].toLowerCase()===gradientDraft[0].toLowerCase()&&gp.stops[1].toLowerCase()===gradientDraft[1].toLowerCase()&&gp.stops[2].toLowerCase()===gradientDraft[2].toLowerCase();
                      return (
                        <button
                          key={gp.label}
                          type="button"
                          onClick={()=>setGradientDraft(gp.stops)}
                          className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-semibold transition active:scale-95 ${
                            active
                              ?'border-blue-500 bg-white dark:bg-sky-500/20 text-blue-700 dark:text-sky-200 shadow-sm'
                              :'border-blue-200/70 dark:border-white/10 bg-white/70 dark:bg-white/5 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <span className="w-3.5 h-2 rounded-full" style={{background:`linear-gradient(90deg, ${gp.stops[0]}, ${gp.stops[1]}, ${gp.stops[2]})`}}/>
                          <span>{gp.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={()=>commitGradient(gradientDraft)}
                    className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-bold transition active:scale-95 ${
                      gradientDirty
                        ?'bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white shadow-sm shadow-blue-500/25'
                        :'border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    <Check size={12} strokeWidth={2.5}/>
                    <span>{gradientDirty?'Set':'Saved'}</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      </section>
      {shouldBackupNudge()&&<div className="text-xs border border-amber-300 bg-amber-50/90 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 rounded-xl p-2.5">Backup recommended · your last JSON backup is over 30 days old</div>}
      <section className="panel flex items-center justify-between gap-3">
        <div className="min-w-0">
          <b className="block text-xs text-slate-900 dark:text-white">Background animation</b>
          <span className="block text-[11px] text-slate-600 dark:text-slate-300">{bgStyle==='dynamic'?'Dynamic · Ocean glitter waves':'Classic · Simple floating shapes'}</span>
        </div>
        <div role="group" aria-label="Background animation style" className="grid grid-cols-2 p-1 rounded-xl bg-blue-50/85 dark:bg-white/5 border border-blue-200/70 dark:border-white/10 shrink-0">
          <button
            type="button"
            aria-pressed={bgStyle==='dynamic'}
            onClick={()=>{setBgStyle('dynamic');localStorage.setItem(LS_BG_STYLE,'dynamic');notify('Dynamic wave background enabled','info')}}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${bgStyle==='dynamic'?'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-sm':'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'}`}
          >
            <Waves size={12}/>
            <span>Dynamic</span>
          </button>
          <button
            type="button"
            aria-pressed={bgStyle==='classic'}
            onClick={()=>{setBgStyle('classic');localStorage.setItem(LS_BG_STYLE,'classic');notify('Classic simple background enabled','info')}}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${bgStyle==='classic'?'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-sm':'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'}`}
          >
            <Sparkles size={12}/>
            <span>Classic</span>
          </button>
        </div>
      </section>
      <section className="panel space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              {lockSupport.hasBiometric?<Fingerprint size={16}/>:<Lock size={15}/>}
            </span>
            <div className="min-w-0">
              <b className="block text-xs text-slate-900 dark:text-white">Mobile Lock · App Security</b>
              <span className="block text-[11px] text-slate-600 dark:text-slate-300 truncate">
                {isNativeMobile()
                  ? lockSupport.available
                    ? lockSupport.hasBiometric
                      ? 'Fingerprint, Face & Phone Lock ready'
                      : 'Phone PIN / Pattern / Password ready'
                    : 'Set up phone lock in Android Settings'
                  : 'Fingerprint & Phone Lock active in Android APK'}
              </span>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={lockEnabled}
            aria-label="Toggle Mobile Lock"
            onClick={()=>void toggleMobileLock(!lockEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${lockEnabled?'bg-gradient-to-r from-blue-600 to-sky-500':'bg-slate-300 dark:bg-slate-700'}`}
          >
            <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${lockEnabled?'translate-x-5':'translate-x-0'}`}/>
          </button>
        </div>
        {lockEnabled&&(
          <div className="pt-2 border-t border-blue-100/80 dark:border-white/10 space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-700 dark:text-slate-200 font-medium">Auto-lock when switching apps</span>
              <button
                type="button"
                role="switch"
                aria-checked={lockOnBg}
                aria-label="Toggle auto lock in background"
                onClick={()=>{const v=!lockOnBg;setLockOnBg(v);localStorage.setItem('bet-app-lock-bg',v?'1':'0')}}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${lockOnBg?'bg-blue-600':'bg-slate-300 dark:bg-slate-700'}`}
              >
                <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${lockOnBg?'translate-x-4':'translate-x-0'}`}/>
              </button>
            </div>
            {isNativeMobile()&&(
              <button
                type="button"
                onClick={()=>setAppLocked(true)}
                className="w-full py-1.5 rounded-xl border border-blue-200/80 dark:border-sky-400/25 bg-blue-50/75 dark:bg-sky-500/15 text-xs font-semibold text-blue-700 dark:text-sky-300 flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              >
                <ShieldCheck size={14}/> Lock App Now
              </button>
            )}
          </div>
        )}
      </section>

      <section className="panel space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 to-cyan-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <BellRing size={15}/>
            </span>
            <div className="min-w-0">
              <b className="block text-xs text-slate-900 dark:text-white">Push &amp; Smart Notifications</b>
              <span className="block text-[11px] text-slate-600 dark:text-slate-300">
                {notifPerm==='granted'?'Active · Branded alerts & logo enabled':notifPerm==='denied'?'Blocked · Allow in App Settings':'Ask permission for reminders & budget alerts'}
              </span>
            </div>
          </div>
          {notifPerm!=='granted'&&(
            <button
              type="button"
              onClick={()=>void handleEnableNotifications()}
              className="shrink-0 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm active:scale-95 transition"
            >
              Allow
            </button>
          )}
        </div>
        <div className="pt-2 border-t border-blue-100/80 dark:border-white/10 space-y-2 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="block text-slate-700 dark:text-slate-200 font-medium">
                Daily check-in alerts ({dailyCheckInTimes.length} {dailyCheckInTimes.length===1?'time':'times'})
              </span>
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                Set multiple custom times · tap any time to edit
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={dailyCheckIn}
              aria-label="Toggle daily check-in reminders"
              onClick={()=>void toggleDailyCheckIn(!dailyCheckIn)}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${dailyCheckIn?'bg-blue-600':'bg-slate-300 dark:bg-slate-700'}`}
            >
              <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${dailyCheckIn?'translate-x-4':'translate-x-0'}`}/>
            </button>
          </div>
          <div className="space-y-1.5">
            {dailyCheckInTimes.map((slot,idx)=>{
              const parsed=parseDailyTime(slot);
              const isEditing=editingReminderIdx===idx;
              const hour12=parsed.hour%12===0?12:parsed.hour%12;
              const isPm=parsed.hour>=12;
              const setParts=(nextH12:number,nextMin:number,nextPm:boolean)=>{
                const h24=nextPm?(nextH12===12?12:nextH12+12):(nextH12===12?0:nextH12);
                void updateDailyCheckInSlot(idx,`${String(h24).padStart(2,'0')}:${String(nextMin).padStart(2,'0')}`);
              };
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-blue-200/75 dark:border-white/10 bg-blue-50/55 dark:bg-white/[0.04] px-2.5 py-1.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={()=>setEditingReminderIdx(isEditing?null:idx)}
                      className="flex items-center gap-1.5 min-w-0 text-left"
                    >
                      <Clock size={13} className="text-blue-600 dark:text-sky-400 shrink-0"/>
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate">
                        Alert {idx+1} · {parsed.label12h}
                      </span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="time"
                        aria-label={`Daily check-in reminder time ${idx+1}`}
                        value={parsed.normalized}
                        onChange={e=>void updateDailyCheckInSlot(idx,e.target.value)}
                        className="rounded-lg border border-blue-200 dark:border-white/15 bg-white dark:bg-[#0b1222] px-2 py-0.5 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-400"
                      />
                      <button
                        type="button"
                        aria-label={`Customize reminder ${idx+1}`}
                        onClick={()=>setEditingReminderIdx(isEditing?null:idx)}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition active:scale-95 ${
                          isEditing
                            ?'border-blue-500 bg-blue-600 text-white'
                            :'border-blue-200/80 dark:border-white/15 bg-white/80 dark:bg-white/10 text-blue-700 dark:text-sky-300'
                        }`}
                      >
                        {isEditing?'Done':'Edit'}
                      </button>
                      {dailyCheckInTimes.length>1&&(
                        <button
                          type="button"
                          aria-label={`Remove reminder ${idx+1}`}
                          onClick={()=>{
                            if(editingReminderIdx===idx)setEditingReminderIdx(null);
                            void removeDailyCheckInSlot(idx);
                          }}
                          className="w-6 h-6 rounded-lg border border-rose-200/80 dark:border-rose-500/30 bg-rose-50/80 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 flex items-center justify-center active:scale-90 transition"
                        >
                          <X size={12}/>
                        </button>
                      )}
                    </div>
                  </div>
                  {isEditing&&(
                    <div className="pt-1.5 border-t border-blue-200/60 dark:border-white/10 space-y-2">
                      <div className="flex flex-wrap gap-1">
                        {[
                          {label:'9:00 AM',val:'09:00'},
                          {label:'1:00 PM',val:'13:00'},
                          {label:'7:00 PM',val:'19:00'},
                          {label:'8:00 PM',val:'20:00'},
                          {label:'8:30 PM',val:'20:30'},
                          {label:'9:00 PM',val:'21:00'},
                        ].map(preset=>(
                          <button
                            key={preset.val}
                            type="button"
                            onClick={()=>void updateDailyCheckInSlot(idx,preset.val)}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition active:scale-95 ${
                              parsed.normalized===preset.val
                                ?'border-blue-500 bg-blue-600 text-white'
                                :'border-blue-200/80 dark:border-white/15 bg-white/85 dark:bg-white/5 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <select
                          aria-label={`Hour for reminder ${idx+1}`}
                          value={hour12}
                          onChange={e=>setParts(Number(e.target.value),parsed.minute,isPm)}
                          className="rounded-lg border border-blue-200 dark:border-white/15 bg-white dark:bg-[#0b1222] px-2 py-1 text-xs font-bold text-slate-900 dark:text-white outline-none"
                        >
                          {Array.from({length:12},(_,i)=>i+1).map(h=>(
                            <option key={h} value={h}>{h} hr</option>
                          ))}
                        </select>
                        <select
                          aria-label={`Minute for reminder ${idx+1}`}
                          value={parsed.minute}
                          onChange={e=>setParts(hour12,Number(e.target.value),isPm)}
                          className="rounded-lg border border-blue-200 dark:border-white/15 bg-white dark:bg-[#0b1222] px-2 py-1 text-xs font-bold text-slate-900 dark:text-white outline-none"
                        >
                          {Array.from({length:60},(_,m)=>m).map(m=>(
                            <option key={m} value={m}>{String(m).padStart(2,'0')} min</option>
                          ))}
                        </select>
                        <div className="grid grid-cols-2 rounded-lg border border-blue-200 dark:border-white/15 bg-white dark:bg-[#0b1222] p-0.5">
                          <button
                            type="button"
                            onClick={()=>setParts(hour12,parsed.minute,false)}
                            className={`rounded-md text-[10px] font-bold transition ${!isPm?'bg-blue-600 text-white':'text-slate-600 dark:text-slate-300'}`}
                          >
                            AM
                          </button>
                          <button
                            type="button"
                            onClick={()=>setParts(hour12,parsed.minute,true)}
                            className={`rounded-md text-[10px] font-bold transition ${isPm?'bg-blue-600 text-white':'text-slate-600 dark:text-slate-300'}`}
                          >
                            PM
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {dailyCheckInTimes.length<MAX_DAILY_CHECKIN_SLOTS&&(
              <button
                type="button"
                onClick={()=>void addDailyCheckInSlot()}
                className="w-full py-1.5 rounded-xl border border-dashed border-blue-300 dark:border-sky-400/35 bg-blue-50/40 dark:bg-sky-500/10 text-[11px] font-bold text-blue-700 dark:text-sky-300 flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              >
                <Plus size={13}/> Add another reminder time
              </button>
            )}
          </div>
          {isNativeMobile()&&exactAlarm!=='unsupported'&&(
            exactAlarm==='granted'?(
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                <span>Exact alarm timing active · Tasks &amp; Daily Alerts on time</span>
                <Check size={13}/>
              </div>
            ):(
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 px-2.5 py-1.5">
                <div className="min-w-0">
                  <span className="block text-[10px] font-bold text-amber-800 dark:text-amber-200">Prevent Android Alarm Delay</span>
                  <span className="block text-[10px] text-amber-700/90 dark:text-amber-300/80">Allow Exact Alarms for on-time Tasks &amp; Check-in</span>
                </div>
                <button
                  type="button"
                  onClick={()=>void handleEnableExactAlarms()}
                  className="shrink-0 rounded-lg bg-amber-500 hover:bg-amber-600 px-2.5 py-1 text-[10px] font-bold text-white active:scale-95 transition"
                >
                  Enable
                </button>
              </div>
            )
          )}
        </div>
        <button
          type="button"
          onClick={()=>void sendTestBrandedNotification()}
          className="w-full py-1.5 rounded-xl border border-sky-200/80 dark:border-sky-400/25 bg-sky-50/75 dark:bg-sky-500/15 text-xs font-semibold text-blue-700 dark:text-sky-300 flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
        >
          <BellRing size={13}/> Send Cool Test Notification
        </button>
      </section>

      <label className="panel block text-xs font-medium text-slate-700 dark:text-slate-200">Monthly budget<input type="number" min="0" value={month.budget} onChange={e=>setStore(s=>setBudget(s,Math.max(0,Number(e.target.value))))} className="input-base mt-1.5"/></label>
      <button onClick={()=>setClearConfirm(true)} className="settings-btn text-rose-600 dark:text-red-400"><RotateCcw size={16}/>Clear this month's entries</button>
      <button onClick={()=>exportMonthCSV(month,store.schema)} className="settings-btn"><Download size={16}/>Export CSV</button>
      <button onClick={()=>exportJSON(store,setStore,notify)} className="settings-btn"><Download size={16}/>JSON backup export</button>
      <button onClick={()=>importJSON(setStore,notify)} className="settings-btn"><Upload size={16}/>Import JSON (merge)</button>
      <ColumnSettings store={store} setStore={setStore} notify={notify}/>
    </main>}
    </div>
    </div>

    <div style={{transform:'translate3d(0,0,0)',willChange:'transform',contain:'layout style'}} className="pointer-events-none fixed bottom-[max(10px,env(safe-area-inset-bottom))] inset-x-2.5 z-40 flex justify-center">
      <nav className="pointer-events-auto relative grid grid-cols-5 items-center w-full max-w-lg h-[78px] rounded-full border border-blue-200/80 dark:border-blue-400/20 bg-white/[0.97] dark:bg-[#070c18]/[0.97] backdrop-blur-sm shadow-[0_10px_28px_-6px_rgba(37,99,235,0.22)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.85)] px-2.5">
        <TabButton icon={<Home size={22}/>} label="Home" active={tab==='home'} onClick={handleHomeTap}/>
        <TabButton icon={<Receipt size={22}/>} label="Expenses" active={tab==='expenses'} onClick={()=>switchTab('expenses')}/>
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={()=>{
              if(tab==='expenses')openSheet();
              else if(tab==='salary')window.dispatchEvent(new Event('open-wallet-entry'));
              else if(tab==='todos')window.dispatchEvent(new Event('open-todo-entry'));
              else setAddChooserOpen(o=>!o);
            }}
            aria-label={tab==='expenses'?'Add expense':tab==='salary'?'Add wallet entry':tab==='todos'?'Add task':'What do you want to add?'}
            className={`group -mt-9 w-[68px] h-[68px] rounded-full bg-gradient-to-br from-blue-600 via-blue-500 to-sky-400 hover:from-blue-500 hover:to-sky-300 active:scale-90 text-white ring-[5px] ring-white/95 dark:ring-[#070c18]/95 shadow-[0_8px_24px_rgba(37,99,235,0.45)] flex items-center justify-center transition-all duration-200 ${addChooserOpen?'rotate-45':''}`}
          >
            <Plus size={30} strokeWidth={2.5} className="transition-transform duration-200 group-hover:rotate-90"/>
          </button>
        </div>
        <TabButton icon={<Wallet size={22}/>} label="Wallet" active={tab==='salary'} onClick={()=>switchTab('salary')}/>
        <TabButton icon={<BarChart3 size={22}/>} label="Stats" active={tab==='stats'} onClick={()=>switchTab('stats')}/>
      </nav>
    </div>

    {addChooserOpen&&<div className="fixed inset-0 z-50">
      <button type="button" className="animate-fade-in absolute inset-0 bg-black/60 backdrop-blur-[2px]" aria-label="Close quick add menu" onClick={()=>setAddChooserOpen(false)}/>
      <div className="animate-sheet-up absolute inset-x-0 bottom-0 mx-auto max-w-lg rounded-t-[28px] bg-white/95 dark:bg-[#070c18]/95 backdrop-blur-xl border-t border-x border-blue-200/80 dark:border-blue-400/20 px-4 pt-3 pb-[calc(18px+env(safe-area-inset-bottom))] shadow-2xl">
        <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/25 mx-auto mb-3.5"/>
        <h3 className="text-base font-bold text-slate-900 dark:text-white text-center mb-4">What do you want to add?</h3>
        <div className="grid grid-cols-3 gap-2.5">
          {[
            {
              title:'Daily Spend',
              sub:'Quick route log',
              icon:<Receipt size={16}/>,
              grad:'from-sky-500 via-blue-500 to-blue-700',
              shadow:'shadow-blue-500/25',
              onClick:()=>{setAddChooserOpen(false);openSheet()},
            },
            {
              title:'Saving',
              sub:'SIP, FD, reserve',
              icon:<PiggyBank size={16}/>,
              grad:'from-emerald-500 via-emerald-600 to-teal-700',
              shadow:'shadow-emerald-500/25',
              onClick:()=>{setAddChooserOpen(false);setHomeWalletKind('saving')},
            },
            {
              title:'Extra Income',
              sub:'Bonus, freelance',
              icon:<TrendingUp size={16}/>,
              grad:'from-indigo-500 via-violet-500 to-purple-700',
              shadow:'shadow-indigo-500/25',
              onClick:()=>{setAddChooserOpen(false);setHomeWalletKind('income')},
            },
            {
              title:'Wallet Spend',
              sub:'Bills, food, rent',
              icon:<TrendingDown size={16}/>,
              grad:'from-rose-500 via-red-500 to-rose-700',
              shadow:'shadow-rose-500/25',
              onClick:()=>{setAddChooserOpen(false);setHomeWalletKind('expense')},
            },
            {
              title:'Family Contrib.',
              sub:'Parents, home',
              icon:<Users size={16}/>,
              grad:'from-amber-500 via-orange-500 to-amber-700',
              shadow:'shadow-amber-500/25',
              onClick:()=>{setAddChooserOpen(false);setHomeWalletKind('family')},
            },
            {
              title:'Reminder',
              sub:'Task & alert',
              icon:<CheckSquare size={16}/>,
              grad:'from-slate-600 via-slate-700 to-slate-800',
              shadow:'shadow-slate-700/25',
              onClick:()=>{setAddChooserOpen(false);switchTab('todos');setTimeout(()=>window.dispatchEvent(new Event('open-todo-entry')),50)},
            },
          ].map(item=>(
            <button
              key={item.title}
              type="button"
              onClick={item.onClick}
              className={`relative overflow-hidden min-h-[104px] rounded-2xl bg-gradient-to-br ${item.grad} p-2.5 text-left text-white shadow-md ${item.shadow} flex flex-col justify-between hover:-translate-y-0.5 active:scale-95 transition-all`}
            >
              <span aria-hidden="true" className="pointer-events-none absolute -top-4 -right-4 w-14 h-14 rounded-full bg-white/15 blur-sm"/>
              <span className="relative z-10 w-8 h-8 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
                {item.icon}
              </span>
              <div className="relative z-10 mt-2">
                <b className="block text-[12.5px] font-bold leading-tight">{item.title}</b>
                <span className="block text-[10px] text-white/85 leading-tight mt-0.5 truncate">{item.sub}</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>}

    {homeWalletKind&&(()=>{
      const wStore=loadSalaryStore();
      return <WalletEntrySheet
        monthKey={month.monthKey}
        initialKind={homeWalletKind}
        editingEntry={null}
        categories={wStore.categories}
        accounts={wStore.accounts}
        onClose={()=>setHomeWalletKind(null)}
        onSave={entry=>saveHomeWalletEntry(entry)}
        onAddCategory={addHomeWalletCategory}
        onDeleteCategory={deleteHomeWalletCategory}
        onAddAccount={addHomeWalletAccount}
        notify={notify}
        uidFn={uid}
      />;
    })()}

    {sheet&&<div className="fixed inset-0 z-50"><button className="animate-fade-in absolute inset-0 bg-black/70 backdrop-blur-[2px]" aria-label="Close entry sheet" onClick={closeSheet}/><div style={{bottom:kbInset.bottom,maxHeight:kbInset.maxH?`${kbInset.maxH}px`:'92dvh'}} className="animate-sheet-up absolute inset-x-0 flex flex-col rounded-t-2xl bg-white/95 dark:bg-[#070c18]/95 backdrop-blur-xl border-t border-blue-200/80 dark:border-blue-400/20 shadow-2xl">
      {editing?<>
        <div className="p-2.5 pb-[calc(10px+env(safe-area-inset-bottom))] overflow-y-auto">
          <div className="flex items-center justify-between mb-1.5"><b className="text-sm text-slate-900 dark:text-white">Edit entry</b><button className="icon-btn !min-h-[32px] !min-w-[32px]" aria-label="Close" onClick={closeSheet}><X size={16}/></button></div>
          <input autoFocus inputMode="decimal" type="text" value={draftAmount} onChange={e=>setDraftAmount(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();saveEntry()}}} placeholder="₹ Amount" className="input-base text-base font-semibold py-1.5"/>
          <div className="flex gap-1.5 overflow-x-auto py-1.5">{visibleColumns.map(c=><button key={c.id} type="button" onClick={()=>setDraftColumn(c.id)} className={`chip !min-h-[34px] px-2.5 ${draftColumn===c.id?'ring-2 ring-blue-500 dark:ring-sky-400 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold':''}`}>{c.shortLabel||c.label}</button>)}</div>
          <div className="grid grid-cols-[132px_1fr] gap-1.5"><input type="date" value={draftDate} onChange={e=>setDraftDate(e.target.value)} className="input-base text-base sm:text-sm py-1.5 px-2"/><input value={draftNote} onChange={e=>setDraftNote(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();saveEntry()}}} placeholder="Note (optional)" className="input-base text-base sm:text-sm py-1.5"/></div>
          <button onClick={saveEntry} className="w-full mt-2 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white text-sm font-semibold shadow-sm">Save</button>
        </div>
      </>:(()=>{
        const batchCount=visibleColumns.filter(c=>(Number(draftAmounts[c.id])||0)>0).length;
        const batchSum=visibleColumns.reduce((s,c)=>s+(Number(draftAmounts[c.id])||0),0);
        return <>
          <div className="flex items-center justify-between gap-1.5 px-2.5 py-2 border-b border-blue-100/80 dark:border-white/10 shrink-0">
            <b className="text-sm shrink-0 text-slate-900 dark:text-white">Add entries</b>
            <div className="flex items-center gap-1">
              <button type="button" onClick={()=>{const d=new Date();d.setDate(d.getDate()-1);prefillBatchDate(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`)}} className="rounded-lg px-2 py-1 text-[11px] font-medium bg-blue-50 dark:bg-sky-500/15 text-blue-700 dark:text-sky-300 hover:bg-blue-100">Yesterday</button>
              <input aria-label="Entry date" type="date" value={draftDate} onChange={e=>prefillBatchDate(e.target.value)} className="input-base !w-auto text-base sm:text-xs py-1 px-2"/>
            </div>
            <button className="icon-btn !min-h-[32px] !min-w-[32px] shrink-0" aria-label="Close" onClick={closeSheet}><X size={16}/></button>
          </div>
          <div className="overflow-y-auto px-2.5 py-1.5 space-y-1.5 flex-1">
            {visibleColumns.map(c=><div key={c.id} className="flex items-center gap-2">
              <div className="min-w-0 flex-1 flex items-center gap-1.5">
                <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">{c.shortLabel||c.label}</span>
                {!!c.defaultFare&&<button type="button" onClick={()=>setDraftAmounts(a=>({...a,[c.id]:String(c.defaultFare)}))} className="shrink-0 rounded-md bg-blue-50 dark:bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-sky-500/25">₹{c.defaultFare}</button>}
              </div>
              <input autoFocus={focusColumn===c.id} inputMode="decimal" type="text" value={draftAmounts[c.id]||''} onChange={e=>setDraftAmounts(a=>({...a,[c.id]:e.target.value}))} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();saveBatch()}}} placeholder="₹ 0" className="input-base !w-24 text-right text-base sm:text-sm font-semibold py-1 px-2"/>
            </div>)}
          </div>
          <div className="px-2.5 pt-1.5 pb-[calc(10px+env(safe-area-inset-bottom))] border-t border-blue-100/80 dark:border-white/10 shrink-0 flex items-center gap-1.5">
            <input value={draftNote} onChange={e=>setDraftNote(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();saveBatch()}}} placeholder="Note (optional)" className="input-base flex-1 text-base sm:text-sm py-1.5"/>
            <button onClick={saveBatch} className="shrink-0 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white text-xs font-semibold shadow-sm">
              {batchCount>0?`Save (${batchCount}) · ${formatINR(batchSum)}`:'Save'}
            </button>
          </div>
        </>;
      })()}
    </div></div>}

    {themeWave&&<span key={themeWave.key} style={{left:themeWave.x,top:themeWave.y}} className={`animate-theme-wave pointer-events-none fixed z-[95] -ml-16 -mt-16 w-32 h-32 rounded-full ${themeWave.toDark?'bg-black/70':'bg-cyan-200/70'}`}/>}
    {insertBurst&&<div key={insertBurst.key} className="pointer-events-none fixed inset-x-0 bottom-24 z-[80] flex items-center justify-center">
      <div className="relative flex items-center justify-center">
        <span className="animate-burst-ring absolute w-24 h-24 rounded-full border-2 border-cyan-400/75"/>
        <span className="animate-burst-ring absolute w-16 h-16 rounded-full border-2 border-emerald-400/80" style={{animationDelay:'80ms'}}/>
        <div className="animate-insert-pop flex items-center gap-2 rounded-2xl border border-cyan-300/60 dark:border-cyan-400/40 bg-white/95 dark:bg-[#0a0a0c]/95 backdrop-blur-xl px-4 py-2.5 shadow-2xl shadow-cyan-500/30">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-cyan-500 text-white shadow-sm">
            <Check size={14} strokeWidth={3}/>
          </span>
          <div className="leading-tight">
            <b className="block text-sm text-slate-900 dark:text-white">{insertBurst.label}</b>
            {insertBurst.sub&&<span className="block text-[10px] font-medium text-cyan-600 dark:text-cyan-400">{insertBurst.sub}</span>}
          </div>
        </div>
      </div>
    </div>}
    {undo&&<div className="animate-toast-in fixed bottom-24 left-1/2 -translate-x-1/2 z-[60] bg-gray-900 text-white rounded-lg px-3 py-2 text-sm flex items-center gap-3 shadow-lg"><span>{undo.label}</span><button onClick={()=>{undo.action();setUndo(null)}} className="font-bold flex items-center gap-1 text-blue-400"><Undo2 size={14}/>Undo</button><button aria-label="Dismiss" onClick={()=>setUndo(null)} className="text-gray-400 hover:text-white"><X size={14}/></button></div>}
    {clearConfirm&&<div className="animate-fade-in fixed inset-0 z-[70] bg-black/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-3"><div className="animate-pop-in bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 rounded-2xl p-4 w-full max-w-sm shadow-2xl"><b className="text-sm">Clear this month's entries?</b><p className="text-xs text-gray-500 my-2">Entries can be restored with Undo.</p><div className="flex gap-2"><button onClick={()=>setClearConfirm(false)} className="flex-1 py-2 border dark:border-white/15 rounded-xl active:scale-95 transition">Cancel</button><button onClick={clearMonthNow} className="flex-1 py-2 rounded-xl bg-red-600 text-white active:scale-95 transition">Clear</button></div></div></div>}
    {appLocked&&<MobileLockScreen support={lockSupport} onUnlocked={()=>setAppLocked(false)}/>}
  </div>
}

function HomeDashboard({
  month,storeMonths,total,budgetPct,dueTodoCount,visibleColumns,flashKey,walletVersion,userName,nameColor,nameGradient,onEditName,onNavigate,onQuickAdd,onQuickAddForDate,onBackToday
}:{
  month:ReturnType<typeof getActiveMonth>;
  storeMonths:Store['months'];
  total:number;
  budgetPct:number;
  dueTodoCount:number;
  visibleColumns:Store['schema']['columns'];
  flashKey:number;
  walletVersion:number;
  userName:string;
  nameColor:string;
  nameGradient:[string,string,string];
  onEditName:()=>void;
  onNavigate:(t:Tab)=>void;
  onQuickAdd:()=>void;
  onQuickAddForDate:(date:string)=>void;
  onBackToday:()=>void;
}){
  const [calendarOpen,setCalendarOpen]=useState(false);
  const [nowHour,setNowHour]=useState(()=>new Date().getHours());
  useEffect(()=>{
    const syncHour=()=>setNowHour(new Date().getHours());
    const id=window.setInterval(syncHour,60000);
    const onVis=()=>{if(document.visibilityState==='visible')syncHour()};
    document.addEventListener('visibilitychange',onVis);
    return()=>{window.clearInterval(id);document.removeEventListener('visibilitychange',onVis)};
  },[]);
  const greeting=nowHour<12?'Good Morning':nowHour<17?'Good Afternoon':'Good Evening';
  const nameColorProps=getNameColorProps(nameColor,nameGradient);
  const [todayEventsCount,setTodayEventsCount]=useState(()=>{
    try{
      const raw=localStorage.getItem('calendarEvents.v1');
      const list=raw?JSON.parse(raw):[];
      const t=todayISO();
      return Array.isArray(list)?list.filter((e:{date?:string})=>e.date===t).length:0;
    }catch{return 0}
  });
  function refreshTodayEvents(){
    try{
      const raw=localStorage.getItem('calendarEvents.v1');
      const list=raw?JSON.parse(raw):[];
      const t=todayISO();
      setTodayEventsCount(Array.isArray(list)?list.filter((e:{date?:string})=>e.date===t).length:0);
    }catch{setTodayEventsCount(0)}
  }
  const wallet=useMemo(()=>{
    if(walletVersion<0)return {salary:0,expenses:0,savings:0,family:0,income:0,goal:0};
    try{
      const raw=localStorage.getItem('salaryTracker.v1');
      if(!raw)return {salary:0,expenses:0,savings:0,family:0,income:0,goal:0};
      const parsed=JSON.parse(raw);
      const months=parsed.months||parsed;
      const m=months?.[month.monthKey]||{};
      const entries=(m.entries||[]) as Array<{kind:string;amount:number}>;
      const prevKeys=Object.keys(months||{}).filter(k=>k<month.monthKey).sort().reverse();
      const salary=m.salary??(prevKeys.length?months[prevKeys[0]]?.salary||0:0);
      const expenses=entries.filter(e=>e.kind==='expense').reduce((s,e)=>s+e.amount,0);
      const savings=entries.filter(e=>e.kind==='saving').reduce((s,e)=>s+e.amount,0);
      const family=entries.filter(e=>e.kind==='family').reduce((s,e)=>s+e.amount,0);
      const income=entries.filter(e=>e.kind==='income').reduce((s,e)=>s+e.amount,0);
      return {salary,expenses,savings,family,income,goal:m.savingsGoal||0};
    }catch{return {salary:0,expenses:0,savings:0,family:0,income:0,goal:0}}
  },[month.monthKey,walletVersion]);

  const todos=useMemo(()=>{
    try{
      const raw=localStorage.getItem('todoReminders.v1');
      const list=(raw?JSON.parse(raw):[]) as Array<{id:string;title:string;date:string;time:string;done:boolean}>;
      return Array.isArray(list)?list.filter(t=>!t.done).sort((a,b)=>`${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)):[];
    }catch{return []}
  },[dueTodoCount]);

  const busFareTotal=useMemo(()=>month.rows.filter(r=>r.columnId!=='others').reduce((s,r)=>s+r.amount,0),[month.rows]);
  const totalMonthlySpend=total+wallet.expenses+wallet.family;
  const walletBalance=wallet.salary+wallet.income-wallet.expenses-wallet.savings-wallet.family;

  const animMonthlySpend=useAnimatedNumber(totalMonthlySpend,260,9999);
  const animBusFare=useAnimatedNumber(busFareTotal,260,9999);
  const animDailyTotal=useAnimatedNumber(total,260,9999);
  const animSaved=useAnimatedNumber(wallet.savings,260,9999);
  const animAvailableCash=useAnimatedNumber(walletBalance,260,9999);

  const [dailyQuote,setDailyQuote]=useState<DailyQuote>(()=>ensureInitialDailyQuote());
  const quoteTheme=useMemo(()=>getDailyQuoteTheme(dailyQuote.date),[dailyQuote.date]);

  useEffect(()=>{
    let active=true;
    const syncToday=()=>{
      const today=todayISO();
      const current=ensureInitialDailyQuote(today);
      if(active)setDailyQuote(current);
      if(current.source==='live')return;
      if(typeof navigator!=='undefined'&&navigator.onLine===false)return;
      fetchLiveDailyQuote(today).then(live=>{
        if(active&&live)setDailyQuote(live);
      });
    };
    syncToday();
    const onVisible=()=>{
      if(document.visibilityState==='visible')syncToday();
    };
    window.addEventListener('online',syncToday);
    document.addEventListener('visibilitychange',onVisible);
    return()=>{
      active=false;
      window.removeEventListener('online',syncToday);
      document.removeEventListener('visibilitychange',onVisible);
    };
  },[]);

  return <>
    {month.monthKey!==currentMonthKey()&&<div className="flex justify-end text-xs"><button onClick={onBackToday} className="glass-pill text-[11px] font-semibold text-blue-700 dark:text-sky-300">Back to today</button></div>}

    {/* Whole Snapshot Hero Card — Calendar-Style S-Curve Notched Corner & Floating Calendar Circle */}
    <div key={flashKey} className={`${flashKey>0?'animate-card-flash':''} relative shrink-0 drop-shadow-[0_14px_26px_rgba(37,99,235,0.34)]`}>
      <button
        type="button"
        onClick={()=>setCalendarOpen(true)}
        aria-label="Open calendar"
        title="Open calendar"
        className="group absolute top-0 right-0 z-20 w-[44px] h-[44px] rounded-full bg-gradient-to-br from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white shadow-lg shadow-blue-600/35 flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-sky-300 active:scale-90 transition"
      >
        <span aria-hidden="true" className="animate-today-ripple pointer-events-none absolute inset-0 rounded-full border-2 border-sky-300/60"/>
        <CalendarDays size={19} strokeWidth={2.3} className="relative z-10 animate-cal-float group-hover:scale-110 transition-transform"/>
        {(todayEventsCount>0||dueTodoCount>0)&&<span className="absolute -top-0.5 -right-0.5 z-20 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-white animate-pulse"/>}
      </button>

      <section
        style={{
          WebkitMaskImage:`url("${CARD_NOTCH_SVG}"), linear-gradient(#000, #000)`,
          WebkitMaskPosition:'top right, 0 0',
          WebkitMaskSize:'70px 70px, 100% 100%',
          WebkitMaskRepeat:'no-repeat, no-repeat',
          WebkitMaskComposite:'xor',
          maskImage:`url("${CARD_NOTCH_SVG}"), linear-gradient(#000, #000)`,
          maskPosition:'top right, 0 0',
          maskSize:'70px 70px, 100% 100%',
          maskRepeat:'no-repeat, no-repeat',
          maskComposite:'exclude',
        }}
        className="hero-card quote-sheen relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#132f6b]/90 via-blue-700/85 to-sky-500/80 backdrop-blur-xl text-white"
      >
        <span aria-hidden="true" className="animate-bubble-a pointer-events-none absolute -top-12 -right-8 w-40 h-40 rounded-full bg-white/15"/>
        <span aria-hidden="true" className="animate-bubble-b pointer-events-none absolute -bottom-14 right-12 w-36 h-36 rounded-full bg-sky-200/20"/>
        {/* Tiny natural micro-glitter specks */}
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <span className="animate-twinkle absolute left-[16%] top-[22%] w-[2px] h-[2px] rounded-full bg-white/60 shadow-[0_0_4px_rgba(255,255,255,0.6)]"/>
          <span className="animate-twinkle absolute left-[44%] top-[16%] w-[3px] h-[3px] rounded-full bg-sky-100/55 shadow-[0_0_5px_rgba(186,230,253,0.55)]" style={{animationDelay:'0.9s'}}/>
          <span className="animate-twinkle absolute left-[68%] top-[36%] w-[2px] h-[2px] rounded-full bg-white/55" style={{animationDelay:'1.6s'}}/>
          <span className="animate-twinkle absolute left-[26%] bottom-[28%] w-[2px] h-[2px] rounded-full bg-sky-100/50" style={{animationDelay:'2.1s'}}/>
          <span className="animate-twinkle absolute right-[20%] bottom-[24%] w-[2px] h-[2px] rounded-full bg-white/55 shadow-[0_0_4px_rgba(255,255,255,0.5)]" style={{animationDelay:'0.4s'}}/>
        </span>
        <div className="relative z-10 px-4 pt-3 pb-3 space-y-2">
          <div className="flex items-start justify-between gap-2 pb-2 pr-12 border-b border-white/15">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 style={nameColorProps.style} className={`truncate text-[21px] sm:text-2xl font-black tracking-tight leading-tight drop-shadow-sm ${nameColorProps.className}`}>
                  Hi {userName||'User'}
                </h1>
                {!userName&&(
                  <button
                    type="button"
                    onClick={onEditName}
                    aria-label="Add your name in Settings"
                    title="Add your name"
                    className="w-6 h-6 rounded-full bg-white/20 hover:bg-white/30 border border-white/30 text-white inline-flex items-center justify-center shrink-0 active:scale-90 transition"
                  >
                    <Pencil size={11}/>
                  </button>
                )}
              </div>
              <p className="mt-0.5 text-xs font-semibold text-sky-200/95">{greeting}</p>
            </div>
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] font-medium text-sky-200/90">{formatMonthLabel(month.monthKey)} · Total monthly spend</span>
            <strong className="text-[24px] font-extrabold leading-tight tracking-tight tabular-nums text-white drop-shadow-sm">{formatINR(Math.round(animMonthlySpend))}</strong>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-0.5">
            <div>
              <span className="block text-[10px] font-medium text-sky-200/80">Bus fare (mo)</span>
              <b className="text-xs sm:text-sm font-bold tabular-nums text-white">{formatINR(Math.round(animBusFare))}</b>
            </div>
            <div>
              <span className="block text-[10px] font-medium text-sky-200/80">Daily expenses</span>
              <b className="text-xs sm:text-sm font-bold tabular-nums text-sky-100">{formatINR(Math.round(animDailyTotal))}</b>
            </div>
            <div>
              <span className="block text-[10px] font-medium text-sky-200/80">Saved</span>
              <b className="text-xs sm:text-sm font-bold tabular-nums text-emerald-300">{formatINR(Math.round(animSaved))}</b>
            </div>
          </div>

          <div className="h-1.5 rounded-full bg-white/20 overflow-hidden"><div className={`progress-shimmer h-full rounded-full transition-all duration-500 ${budgetPct>115?'bg-gradient-to-r from-red-400 via-orange-300 to-white shadow-[0_0_10px_rgba(248,113,113,0.8)]':budgetPct>100?'bg-gradient-to-r from-orange-300 via-amber-200 to-white shadow-[0_0_10px_rgba(251,146,60,0.8)]':'bg-gradient-to-r from-emerald-300 via-cyan-200 to-white shadow-[0_0_10px_rgba(103,232,249,0.8)]'}`} style={{width:`${Math.min(100,budgetPct)}%`}}/></div>

          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
            <span className={`inline-flex items-center gap-1.5 min-w-0 truncate ${walletBalance<0?'text-rose-300':'text-emerald-200'}`}>
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${walletBalance<0?'bg-rose-400 shadow-[0_0_8px_#fb7185]':'bg-emerald-300 shadow-[0_0_8px_#6ee7b7]'}`}/>
              <span className="truncate">Available cash {formatINR(Math.round(animAvailableCash))}</span>
            </span>
            <button onClick={onQuickAdd} className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/18 hover:bg-white/28 backdrop-blur-md border border-white/25 px-2.5 py-0.5 text-[11px] font-semibold text-white active:scale-95 transition">
              <Plus size={12}/> Quick log
            </button>
          </div>
        </div>
      </section>
    </div>

    {/* Compact 2x2 Module Shortcuts */}
    <div className="shrink-0 grid grid-cols-2 gap-2">
      <button onClick={()=>onNavigate('expenses')} className="panel !py-3 !px-3 min-h-[62px] group flex items-center gap-2.5 text-left hover:-translate-y-0.5 hover:border-blue-300 dark:hover:border-sky-400/40 active:scale-[0.98] transition-all">
        <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sm shadow-sky-500/25 flex items-center justify-center shrink-0">
          <Receipt size={17}/>
        </span>
        <div className="min-w-0 flex-1">
          <b className="block text-xs text-slate-900 dark:text-white">Expenses</b>
          <span className="block truncate text-[10px] font-medium text-slate-600 dark:text-slate-300">{month.rows.length} entries</span>
        </div>
        <ChevronRight size={14} className="text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition shrink-0"/>
      </button>

      <button onClick={()=>onNavigate('salary')} className="panel !py-3 !px-3 min-h-[62px] group flex items-center gap-2.5 text-left hover:-translate-y-0.5 hover:border-blue-300 dark:hover:border-sky-400/40 active:scale-[0.98] transition-all">
        <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-500/25 flex items-center justify-center shrink-0">
          <Wallet size={17}/>
        </span>
        <div className="min-w-0 flex-1">
          <b className="block text-xs text-slate-900 dark:text-white">Wallet</b>
          <span className="block truncate text-[10px] font-medium text-slate-600 dark:text-slate-300">Sal {formatINR(wallet.salary)}</span>
        </div>
        <ChevronRight size={14} className="text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition shrink-0"/>
      </button>

      <button onClick={()=>onNavigate('todos')} className="panel !py-3 !px-3 min-h-[62px] group relative flex items-center gap-2.5 text-left hover:-translate-y-0.5 hover:border-blue-300 dark:hover:border-sky-400/40 active:scale-[0.98] transition-all">
        <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-sm shadow-emerald-500/25 flex items-center justify-center shrink-0">
          <CheckSquare size={17}/>
        </span>
        <div className="min-w-0 flex-1">
          <b className="block text-xs text-slate-900 dark:text-white">Tasks</b>
          <span className="block truncate text-[10px] font-medium text-slate-600 dark:text-slate-300">{todos.length} active</span>
        </div>
        {dueTodoCount>0?(
          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center animate-pulse shrink-0">{dueTodoCount}</span>
        ):(
          <ChevronRight size={14} className="text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition shrink-0"/>
        )}
      </button>

      <button onClick={()=>onNavigate('stats')} className="panel !py-3 !px-3 min-h-[62px] group flex items-center gap-2.5 text-left hover:-translate-y-0.5 hover:border-blue-300 dark:hover:border-sky-400/40 active:scale-[0.98] transition-all">
        <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-cyan-600 text-white shadow-sm shadow-cyan-500/25 flex items-center justify-center shrink-0">
          <BarChart3 size={17}/>
        </span>
        <div className="min-w-0 flex-1">
          <b className="block text-xs text-slate-900 dark:text-white">Analytics</b>
          <span className="block truncate text-[10px] font-medium text-slate-600 dark:text-slate-300">Charts &amp; pace</span>
        </div>
        <ChevronRight size={14} className="text-slate-400 group-hover:text-sky-600 group-hover:translate-x-0.5 transition shrink-0"/>
      </button>
    </div>

    {/* Compact Utility Shortcuts */}
    <div className="shrink-0 grid grid-cols-2 gap-2">
      <button onClick={()=>onNavigate('history')} className="panel !py-2 !px-3 min-h-[38px] flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-300 dark:hover:border-sky-400/40 active:scale-[0.98] transition">
        <History size={14} className="text-blue-600 dark:text-sky-400"/>
        <span>Month History</span>
      </button>
      <button onClick={()=>onNavigate('settings')} className="panel !py-2 !px-3 min-h-[38px] flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-300 dark:hover:border-sky-400/40 active:scale-[0.98] transition">
        <Settings size={14} className="text-slate-600 dark:text-slate-300"/>
        <span>Settings</span>
      </button>
    </div>

    {/* Compact Daily Nature & Gentle Reminder */}
    <DailyNatureBanner compact />

    <aside
      style={{'--quote-bg-light':quoteTheme.lightBg,'--quote-bg-dark':quoteTheme.darkBg} as React.CSSProperties}
      className={`shrink-0 quote-spotlight quote-sheen relative overflow-hidden rounded-2xl border px-3 py-1.5 transition-all duration-500 ${quoteTheme.border} ${quoteTheme.shadow}`}
    >
      <span aria-hidden="true" className="pointer-events-none select-none absolute -top-2 right-3 text-5xl font-serif leading-none text-white/[0.08]">“</span>
      <span aria-hidden="true" className={`pointer-events-none absolute -bottom-6 -left-6 w-20 h-20 rounded-full blur-xl ${quoteTheme.glow}`}/>
      <div className="relative z-10 flex items-center justify-between gap-2 mb-1">
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 px-2 py-0.5 text-[10px] font-semibold tracking-wide ${quoteTheme.pillText}`}>
          <Heart size={10} className={`${quoteTheme.heart} animate-pulse`}/>
          Gentle Reminder
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-2 py-0.5 text-[9px] font-medium text-white/80">
          <span className={`w-1.5 h-1.5 rounded-full ${dailyQuote.source==='live'?'bg-emerald-400 shadow-[0_0_6px_#34d399]':'bg-amber-300'}`}/>
          — {dailyQuote.author}
        </span>
      </div>
      <p className="relative z-10 text-[11px] leading-snug font-medium text-white/95 line-clamp-2">
        “{dailyQuote.text}”
      </p>
    </aside>

    {calendarOpen&&(
      <HomeCalendarModal
        initialMonthKey={month.monthKey}
        storeMonths={storeMonths}
        columns={visibleColumns}
        onClose={()=>setCalendarOpen(false)}
        onNavigate={t=>onNavigate(t)}
        onLogExpenseForDate={date=>onQuickAddForDate(date)}
        onEventsChanged={refreshTodayEvents}
      />
    )}
  </>;
}

function TabButton({icon,label,active,onClick}:{icon:React.ReactNode;label:string;active:boolean;onClick:()=>void}){return <button type="button" onClick={onClick} className={`flex flex-col items-center justify-center gap-1 py-1 text-[12px] font-semibold active:scale-95 transition-colors duration-150 ${active?'text-blue-700 dark:text-sky-300':'text-slate-600 dark:text-slate-300'}`}><span className={`px-[18px] py-1.5 rounded-full transition-colors duration-150 ${active?'bg-blue-100/90 dark:bg-sky-500/25 text-blue-600 dark:text-sky-300':'bg-transparent'}`}>{icon}</span><span className="leading-none">{label}</span></button>}

function ExpenseHistory({store,month,onSelectMonth,onDeleteMonth,onEditRow,onDeleteRow,onExportCSV}:{store:Store;month:ReturnType<typeof getActiveMonth>;onSelectMonth:(key:string)=>void;onDeleteMonth:(key:string)=>void;onEditRow:(row:ExpenseRow)=>void;onDeleteRow:(row:ExpenseRow)=>void;onExportCSV:()=>void}){
 const [category,setCategory]=useState<'all'|'expenses'|'wallet'>('all');
 const [expandedDate,setExpandedDate]=useState<string|null>(null);
 const [expandedWalletDate,setExpandedWalletDate]=useState<string|null>(null);

 const walletStore=useMemo(()=>loadSalaryStore(),[]);
 const allMonthKeys=useMemo(()=>{
  const keys=new Set<string>([...Object.keys(store.months),...Object.keys(walletStore.months)]);
  return [...keys].sort().reverse();
 },[store.months,walletStore.months]);

 const dayRows=useMemo(()=>{
  const map=new Map<string,ExpenseRow[]>();
  for(const r of month.rows){const arr=map.get(r.date)||[];arr.push(r);map.set(r.date,arr)}
  return [...map.entries()].sort((a,b)=>b[0].localeCompare(a[0]));
 },[month.rows]);
 const total=monthlyTotal(month.rows);
 const left=remainingBudget(month.budget,month.rows);

 const walletMonth=walletStore.months[month.monthKey];
 const walletEntries=useMemo(()=>{
  const list=walletMonth?.entries||[];
  return [...list].sort((a,b)=>b.date.localeCompare(a.date));
 },[walletMonth]);
 const walletDayRows=useMemo(()=>{
  const map=new Map<string,SalaryEntry[]>();
  for(const e of walletEntries){const arr=map.get(e.date)||[];arr.push(e);map.set(e.date,arr)}
  return [...map.entries()].sort((a,b)=>b[0].localeCompare(a[0]));
 },[walletEntries]);
 const walletSalary=walletMonth?.salary??0;
 const walletIncome=walletEntries.filter(e=>e.kind==='income').reduce((s,e)=>s+e.amount,0);
 const walletExpenses=walletEntries.filter(e=>e.kind==='expense').reduce((s,e)=>s+e.amount,0);
 const walletSavings=walletEntries.filter(e=>e.kind==='saving').reduce((s,e)=>s+e.amount,0);
 const walletFamily=walletEntries.filter(e=>e.kind==='family').reduce((s,e)=>s+e.amount,0);
 const walletNet=walletSalary+walletIncome-walletExpenses-walletSavings-walletFamily;

 return <div className="w-full min-w-0 space-y-3">
  <div className="flex items-center justify-between">
   <h2 className="glass-pill text-xs font-bold">Month History</h2>
   <button onClick={onExportCSV} className="inline-flex items-center gap-1 rounded-xl border border-blue-200/75 dark:border-blue-400/20 bg-white/85 dark:bg-[#070c18]/80 backdrop-blur-md px-2.5 py-1 text-xs font-semibold text-blue-700 dark:text-sky-300 hover:bg-blue-50/80 dark:hover:bg-blue-500/15 shadow-sm transition"><Download size={13}/>CSV</button>
  </div>

  {/* Month Selector Strip */}
  <div className="flex gap-2 overflow-x-auto pb-1">
   {allMonthKeys.map(key=>{
    const m=store.months[key];
    const wm=walletStore.months[key];
    const expTotal=m?monthlyTotal(m.rows):0;
    const expCount=m?.rows?.length??0;
    const walCount=wm?.entries?.length??0;
    const active=key===month.monthKey;
    return <div key={key} className={`shrink-0 rounded-xl border px-3 py-2 flex items-center gap-2 backdrop-blur-lg transition ${active?'border-blue-400 bg-blue-50/85 dark:border-sky-400/60 dark:bg-sky-950/35 shadow-sm':'border-blue-200/75 dark:border-blue-400/20 bg-white/75 dark:bg-[#070c18]/70'}`}>
     <button className="text-left" onClick={()=>onSelectMonth(key)}>
      <b className="block text-xs text-slate-900 dark:text-white">{formatMonthLabel(key)}</b>
      <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">{formatINR(expTotal)} · {expCount}{walCount>0?` · ${walCount}w`:''}</span>
     </button>
     {key!==currentMonthKey()&&m&&<button aria-label="Delete month" onClick={()=>onDeleteMonth(key)} className="p-1 text-rose-500 dark:text-red-400 hover:bg-rose-50 dark:hover:bg-red-950/30 rounded-lg"><Trash2 size={14}/></button>}
    </div>;
   })}
  </div>

  {/* Category Switcher: All / Daily Expenses / Wallet */}
  <div className="panel !p-1 grid grid-cols-3 gap-1">
   {([['all','All Records'],['expenses','Daily Expenses'],['wallet','Wallet']] as const).map(([id,label])=>(
    <button
     key={id}
     type="button"
     onClick={()=>setCategory(id)}
     className={`py-1.5 rounded-xl text-xs font-semibold transition-all ${category===id?'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-sm':'text-slate-600 dark:text-slate-300 hover:bg-blue-50/70 dark:hover:bg-white/5'}`}
    >
     {label}
    </button>
   ))}
  </div>

  {/* Daily Expenses Section */}
  {(category==='all'||category==='expenses')&&(
   <section key={`hist-exp-${month.monthKey}`} className="animate-tab-in panel !p-0 overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-blue-100/80 dark:border-white/10 text-xs">
     <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
      <Receipt size={13} className="text-sky-600 dark:text-sky-400"/>
      Daily Expenses · {formatMonthLabel(month.monthKey)}
     </span>
     <span className="text-slate-600 dark:text-slate-300">Spent <b className="text-slate-900 dark:text-white">{formatINR(total)}</b> · Left <b className={left<0?'text-rose-600 dark:text-red-400':'text-emerald-600 dark:text-emerald-400'}>{formatINR(left)}</b></span>
    </div>
    {dayRows.length===0?<p className="p-6 text-center text-xs text-slate-600 dark:text-slate-300">No daily expenses recorded for {formatMonthLabel(month.monthKey)}.</p>:<div className="overflow-x-auto">
     <table className="w-full text-left border-collapse text-xs">
      <thead>
       <tr className="border-b border-blue-100/80 dark:border-white/10 bg-blue-50/60 dark:bg-blue-950/25 text-[11px] text-slate-600 dark:text-slate-300">
        <th className="py-2 px-2.5 font-semibold whitespace-nowrap">Date</th>
        <th className="py-2 px-2 font-semibold">Routes &amp; Notes</th>
        <th className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Total</th>
       </tr>
      </thead>
      <tbody className="divide-y divide-blue-100/70 dark:divide-white/10">
       {dayRows.map(([date,entries])=>{
        const dayTotal=entries.reduce((s,r)=>s+r.amount,0);
        const dObj=new Date(`${date}T00:00:00`);
        const dayLabel=`${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5,7))-1].slice(0,3)}`;
        const weekday=dObj.toLocaleDateString('en-IN',{weekday:'short'});
        const notes=[...new Set(entries.map(r=>r.note).filter(Boolean))];
        const isOpen=expandedDate===date;
        return <>
         <tr key={date} onClick={()=>setExpandedDate(isOpen?null:date)} className="cursor-pointer hover:bg-blue-50/45 dark:hover:bg-white/[0.04] transition">
          <td className="py-2 px-2.5 whitespace-nowrap align-top">
           <span className="font-semibold text-slate-900 dark:text-slate-100 block">{dayLabel}</span>
           <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300">{weekday}</span>
          </td>
          <td className="py-2 px-2 align-top">
           <div className="flex flex-wrap gap-1">
            {entries.map(r=>{
             const col=store.schema.columns.find(c=>c.id===r.columnId);
             const routeLabel=col?.shortLabel||col?.label||'Other';
             return <span key={r.id} className="inline-flex items-center gap-1 rounded-md bg-blue-50/85 dark:bg-sky-500/15 border border-blue-100/70 dark:border-sky-400/15 px-1.5 py-0.5 text-[11px] text-slate-800 dark:text-slate-200">
              <span>{routeLabel}</span>
              <b className="text-blue-700 dark:text-sky-300">{formatINR(r.amount)}</b>
             </span>;
            })}
           </div>
           {notes.length>0&&<p className="mt-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 break-words">Note: {notes.join(' · ')}</p>}
          </td>
          <td className="py-2 px-2.5 text-right font-bold tabular-nums whitespace-nowrap align-top text-slate-950 dark:text-white">{formatINR(dayTotal)}</td>
         </tr>
         {isOpen&&<tr key={`${date}-detail`} className="animate-accordion bg-blue-50/45 dark:bg-blue-950/20">
          <td colSpan={3} className="px-2.5 py-1.5">
           <div className="space-y-1">
            {entries.map(r=>{
             const col=store.schema.columns.find(c=>c.id===r.columnId);
             return <div key={r.id} className="flex items-center justify-between gap-2 text-[11px] py-0.5">
              <div className="min-w-0 flex-1">
               <span className="block truncate font-medium text-slate-800 dark:text-slate-100">{col?.label||'Other'}</span>
               {r.note&&<span className="block text-[10.5px] font-medium text-sky-700 dark:text-sky-300 break-words">Note: {r.note}</span>}
              </div>
              <div className="flex items-center gap-1 shrink-0">
               <b className="tabular-nums text-slate-900 dark:text-white">{formatINR(r.amount)}</b>
               <button aria-label="Edit entry" onClick={e=>{e.stopPropagation();onEditRow(r)}} className="p-1 text-slate-600 dark:text-slate-300 hover:text-blue-600 rounded"><Pencil size={12}/></button>
               <button aria-label="Delete entry" onClick={e=>{e.stopPropagation();onDeleteRow(r)}} className="p-1 text-rose-500 dark:text-red-400 hover:bg-rose-50 dark:hover:bg-red-950/30 rounded"><Trash2 size={12}/></button>
              </div>
             </div>;
            })}
           </div>
          </td>
         </tr>}
        </>;
       })}
      </tbody>
      <tfoot>
       <tr className="border-t border-blue-200/75 dark:border-white/10 bg-blue-50/60 dark:bg-blue-950/25 font-semibold text-slate-900 dark:text-white">
        <td colSpan={2} className="py-2 px-2.5">Total ({dayRows.length} {dayRows.length===1?'day':'days'} · {month.rows.length} entries)</td>
        <td className="py-2 px-2.5 text-right tabular-nums">{formatINR(total)}</td>
       </tr>
      </tfoot>
     </table>
    </div>}
   </section>
  )}

  {/* Wallet Records Section */}
  {(category==='all'||category==='wallet')&&(
   <section key={`hist-wal-${month.monthKey}`} className="animate-tab-in panel !p-0 overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-blue-100/80 dark:border-white/10 text-xs">
     <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
      <Wallet size={13} className="text-indigo-600 dark:text-indigo-400"/>
      Wallet Records · {formatMonthLabel(month.monthKey)}
     </span>
     <span className="text-[11px] text-slate-600 dark:text-slate-300">
      Out <b className="text-rose-600 dark:text-rose-400">{formatINR(walletExpenses)}</b> · Fam <b className="text-amber-600 dark:text-amber-400">{formatINR(walletFamily)}</b> · Saved <b className="text-emerald-600 dark:text-emerald-400">{formatINR(walletSavings)}</b> · Net <b className={walletNet<0?'text-rose-600 dark:text-red-400':'text-slate-900 dark:text-white'}>{formatINR(walletNet)}</b>
     </span>
    </div>
    {walletDayRows.length===0?<p className="p-6 text-center text-xs text-slate-600 dark:text-slate-300">No wallet records for {formatMonthLabel(month.monthKey)}.</p>:<div className="overflow-x-auto">
     <table className="w-full text-left border-collapse text-xs">
      <thead>
       <tr className="border-b border-blue-100/80 dark:border-white/10 bg-indigo-50/60 dark:bg-indigo-950/25 text-[11px] text-slate-600 dark:text-slate-300">
        <th className="py-2 px-2.5 font-semibold whitespace-nowrap">Date</th>
        <th className="py-2 px-2 font-semibold">Category &amp; Reason</th>
        <th className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Net</th>
       </tr>
      </thead>
      <tbody className="divide-y divide-blue-100/70 dark:divide-white/10">
       {walletDayRows.map(([date,entries])=>{
        const dObj=new Date(`${date}T00:00:00`);
        const dayLabel=`${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5,7))-1].slice(0,3)}`;
        const weekday=dObj.toLocaleDateString('en-IN',{weekday:'short'});
        const dayDelta=entries.reduce((s,e)=>s+(e.kind==='income'?e.amount:-e.amount),0);
        const notes=[...new Set(entries.map(e=>e.note?.trim()).filter(Boolean))];
        const isOpen=expandedWalletDate===date;
        return <>
         <tr key={`w-${date}`} onClick={()=>setExpandedWalletDate(isOpen?null:date)} className="cursor-pointer hover:bg-blue-50/45 dark:hover:bg-white/[0.04] transition">
          <td className="py-2 px-2.5 whitespace-nowrap align-top">
           <span className="font-semibold text-slate-900 dark:text-slate-100 block">{dayLabel}</span>
           <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300">{weekday}</span>
          </td>
          <td className="py-2 px-2 align-top">
           <div className="flex flex-wrap gap-1">
            {entries.map(e=>{
             const badgeColor=e.kind==='expense'?'bg-rose-50/90 dark:bg-rose-500/15 border-rose-200/70 dark:border-rose-400/20 text-rose-700 dark:text-rose-300':e.kind==='saving'?'bg-emerald-50/90 dark:bg-emerald-500/15 border-emerald-200/70 dark:border-emerald-400/20 text-emerald-700 dark:text-emerald-300':e.kind==='income'?'bg-blue-50/90 dark:bg-sky-500/15 border-blue-200/70 dark:border-sky-400/20 text-blue-700 dark:text-sky-300':'bg-amber-50/90 dark:bg-amber-500/15 border-amber-200/70 dark:border-amber-400/20 text-amber-700 dark:text-amber-300';
             return <span key={e.id} className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] ${badgeColor}`}>
              <span>{e.category}</span>
              <b>{formatINR(e.amount)}</b>
             </span>;
            })}
           </div>
           {notes.length>0&&<p className="mt-1 text-[11px] font-medium text-indigo-700 dark:text-sky-300 break-words">Reason: {notes.join(' · ')}</p>}
          </td>
          <td className={`py-2 px-2.5 text-right font-bold tabular-nums whitespace-nowrap align-top ${dayDelta<0?'text-rose-600 dark:text-rose-400':dayDelta>0?'text-emerald-600 dark:text-emerald-400':'text-slate-900 dark:text-white'}`}>
           {dayDelta>0?'+':dayDelta<0?'-':''}{formatINR(Math.abs(dayDelta))}
          </td>
         </tr>
         {isOpen&&<tr key={`w-${date}-detail`} className="animate-accordion bg-indigo-50/40 dark:bg-indigo-950/20">
          <td colSpan={3} className="px-2.5 py-1.5">
           <div className="space-y-1.5">
            {entries.map(e=>{
             const sign=e.kind==='expense'||e.kind==='family'?'-':e.kind==='income'?'+':'';
             const amtColor=e.kind==='expense'?'text-rose-600 dark:text-rose-400':e.kind==='saving'?'text-emerald-600 dark:text-emerald-400':e.kind==='income'?'text-blue-600 dark:text-sky-400':'text-amber-600 dark:text-amber-400';
             return <div key={e.id} className="flex items-start justify-between gap-2 text-[11px] py-0.5">
              <div className="min-w-0 flex-1">
               <span className="block font-medium text-slate-800 dark:text-slate-100">
                {e.category}{' '}
                <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">· {e.account||'Bank / UPI'}</span>
               </span>
               {e.note&&<span className="block text-[10.5px] font-medium text-indigo-700 dark:text-sky-300 break-words">{e.kind==='expense'||e.kind==='family'?'Reason: ':'Note: '}{e.note}</span>}
              </div>
              <b className={`tabular-nums shrink-0 ${amtColor}`}>{sign}{formatINR(e.amount)}</b>
             </div>;
            })}
           </div>
          </td>
         </tr>}
        </>;
       })}
      </tbody>
      <tfoot>
       <tr className="border-t border-blue-200/75 dark:border-white/10 bg-indigo-50/60 dark:bg-indigo-950/25 font-semibold text-slate-900 dark:text-white">
        <td colSpan={2} className="py-2 px-2.5">Total ({walletDayRows.length} {walletDayRows.length===1?'day':'days'} · {walletEntries.length} entries)</td>
        <td className="py-2 px-2.5 text-right tabular-nums">{formatINR(walletNet)}</td>
       </tr>
      </tfoot>
     </table>
    </div>}
   </section>
  )}
 </div>;
}

function ExpenseStats({store,month}:{store:Store;month:ReturnType<typeof getActiveMonth>}){
 const [mode,setMode]=useState<'expenses'|'wallet'|'both'>('expenses');
 const [selectedDay,setSelectedDay]=useState<string|null>(null);
 const [selectedWalletDay,setSelectedWalletDay]=useState<string|null>(null);

 // --- Daily Expenses Data ---
 const daily=new Map<string,number>();for(const r of month.rows)daily.set(r.date,(daily.get(r.date)||0)+r.amount);const entries=[...daily.entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-30);const max=Math.max(...entries.map(v=>v[1]),1);
 const peakEntry=entries.reduce<[string,number]|null>((best,cur)=>!best||cur[1]>best[1]?cur:best,null);
 const activeRows=selectedDay?month.rows.filter(r=>r.date===selectedDay):month.rows;
 const sums=store.schema.columns.map(c=>({c,value:activeRows.filter(r=>r.columnId===c.id).reduce((s,r)=>s+r.amount,0)})).filter(v=>v.value>0);const maxSum=Math.max(...sums.map(v=>v.value),1);
 const selectedTotal=activeRows.reduce((s,r)=>s+r.amount,0);
 const selectedNotes=selectedDay?[...new Set(activeRows.map(r=>r.note).filter(Boolean))]:[];
 const weekStart=new Date();weekStart.setDate(weekStart.getDate()-6);const weekStartISO=`${weekStart.getFullYear()}-${String(weekStart.getMonth()+1).padStart(2,'0')}-${String(weekStart.getDate()).padStart(2,'0')}`;const weekly=month.rows.filter(r=>r.date>=weekStartISO).reduce((s,r)=>s+r.amount,0);
 const keys=Object.keys(store.months).sort();const i=keys.indexOf(month.monthKey);const prev=i>0?store.months[keys[i-1]]:undefined;const prevTotal=prev?monthlyTotal(prev.rows):0;const delta=prevTotal?((monthlyTotal(month.rows)-prevTotal)/prevTotal)*100:0;
 const activeEntry=selectedDay?entries.find(([d])=>d===selectedDay):peakEntry||entries[entries.length-1];
 const W=320,H=110,PX=14,PT=18,PB=18,usableW=W-PX*2,usableH=H-PT-PB;
 const pts=entries.map(([date,value],idx)=>({
  date,value,
  x:entries.length===1?W/2:PX+(idx/(entries.length-1))*usableW,
  y:PT+usableH-(value/max)*usableH
 }));
 const linePath=pts.map((p,idx)=>`${idx===0?'M':'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
 const areaPath=pts.length>1?`${linePath} L${pts[pts.length-1].x.toFixed(1)},${PT+usableH} L${pts[0].x.toFixed(1)},${PT+usableH} Z`:'';
 const fmtDay=(d:string)=>`${Number(d.slice(8))} ${MONTH_NAMES[Number(d.slice(5,7))-1].slice(0,3)}`;

 // --- Wallet Data (read-only from salaryTracker.v1) ---
 const wallet=useMemo(()=>{
  type WEntry={id:string;date:string;kind:string;category:string;account?:string;amount:number;note?:string};
  try{
   const raw=localStorage.getItem('salaryTracker.v1');
   if(!raw)return {salary:0,goal:0,entries:[] as WEntry[]};
   const parsed=JSON.parse(raw);
   const months=parsed.months||parsed;
   const m=months?.[month.monthKey]||{};
   const prevKeys=Object.keys(months||{}).filter(k=>k<month.monthKey).sort().reverse();
   const salary=m.salary??(prevKeys.length?months[prevKeys[0]]?.salary||0:0);
   return {salary:Number(salary)||0,goal:Number(m.savingsGoal)||0,entries:Array.isArray(m.entries)?(m.entries as WEntry[]):[]};
  }catch{return {salary:0,goal:0,entries:[] as WEntry[]}}
 },[month.monthKey]);

 const wIncome=wallet.salary+wallet.entries.filter(e=>e.kind==='income').reduce((s,e)=>s+e.amount,0);
 const wExpense=wallet.entries.filter(e=>e.kind==='expense').reduce((s,e)=>s+e.amount,0);
 const wFamily=wallet.entries.filter(e=>e.kind==='family').reduce((s,e)=>s+e.amount,0);
 const wSaving=wallet.entries.filter(e=>e.kind==='saving').reduce((s,e)=>s+e.amount,0);
 const wBalance=wIncome-wExpense-wFamily-wSaving;
 const wExpPct=wIncome>0?Math.min(100,(wExpense/wIncome)*100):0;
 const wFamPct=wIncome>0?Math.min(100-wExpPct,(wFamily/wIncome)*100):0;
 const wSavPct=wIncome>0?Math.min(100-wExpPct-wFamPct,(wSaving/wIncome)*100):0;
 const wSaveRate=wIncome>0?Math.round((wSaving/wIncome)*100):0;
 const wDailyMap=new Map<string,number>();
 for(const e of wallet.entries)if(e.kind==='expense'||e.kind==='saving'||e.kind==='family')wDailyMap.set(e.date,(wDailyMap.get(e.date)||0)+e.amount);
 const wDaily=[...wDailyMap.entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-30);
 const wMaxDay=Math.max(...wDaily.map(v=>v[1]),1);
 const wPeak=wDaily.reduce<[string,number]|null>((b,c)=>!b||c[1]>b[1]?c:b,null);
 const wActiveRows=selectedWalletDay?wallet.entries.filter(e=>e.date===selectedWalletDay&&(e.kind==='expense'||e.kind==='saving'||e.kind==='family')):wallet.entries.filter(e=>e.kind==='expense'||e.kind==='saving'||e.kind==='family');
 const wCatMap=new Map<string,{kind:string;total:number}>();
 for(const e of wActiveRows){const k=`${e.kind}:${e.category}`;const cur=wCatMap.get(k)||{kind:e.kind,total:0};cur.total+=e.amount;wCatMap.set(k,cur)}
 const wCats=[...wCatMap.entries()].map(([k,v])=>({cat:k.split(':').slice(1).join(':'),kind:v.kind,total:v.total})).sort((a,b)=>b.total-a.total);
 const wCatMax=Math.max(...wCats.map(c=>c.total),1);
 const wAccMap=new Map<string,number>();
 for(const e of wActiveRows){const acc=e.account||'Bank / UPI';wAccMap.set(acc,(wAccMap.get(acc)||0)+e.amount)}
 const wAccs=[...wAccMap.entries()].sort((a,b)=>b[1]-a[1]);
 const animWeekly=useAnimatedNumber(weekly,260,9999);
 const animWIncome=useAnimatedNumber(wIncome,260,9999);
 const animWSaving=useAnimatedNumber(wSaving,260,9999);

 return <div className="w-full min-w-0 space-y-3" onClick={()=>{if(selectedDay)setSelectedDay(null);if(selectedWalletDay)setSelectedWalletDay(null)}}>
  {/* Mode Switcher */}
  <div className="panel !p-1 grid grid-cols-3 gap-1" onClick={e=>e.stopPropagation()}>
   {([['expenses','Daily Expenses'],['wallet','Wallet & Savings'],['both','Both']] as const).map(([id,label])=>(
    <button key={id} type="button" onClick={()=>setMode(id)} className={`py-1.5 rounded-xl text-xs font-semibold transition-all ${mode===id?'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-sm':'text-slate-600 dark:text-slate-300 hover:bg-blue-50/70 dark:hover:bg-white/5'}`}>
     {label}
    </button>
   ))}
  </div>

  {(mode==='expenses'||mode==='both')&&<div key={`exp-${mode}`} className="animate-tab-in space-y-3">
   {mode==='both'&&<div><div className="glass-pill"><Receipt size={14} className="text-sky-500"/><b className="text-xs uppercase tracking-wider text-slate-800 dark:text-sky-300">Daily Expenses</b></div></div>}
   <div className="grid grid-cols-2 gap-2">
    <div className="stat"><span>Last 7 days</span><b>{formatINR(animWeekly)}</b></div>
    <div className="stat"><span>vs last month</span><b className={delta>0?'text-rose-600 dark:text-red-400':'text-emerald-600 dark:text-emerald-400'}>{delta>=0?'+':''}{delta.toFixed(0)}%</b></div>
   </div>
   <section className="panel">
    <div className="flex items-center justify-between gap-2">
     <b className="text-sm text-slate-900 dark:text-white">Spending trend</b>
     {peakEntry&&<span className="rounded-full bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-700/60 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">Peak: {fmtDay(peakEntry[0])} · {formatINR(peakEntry[1])}</span>}
    </div>
    {entries.length===0?<p className="py-8 text-center text-xs text-slate-600 dark:text-slate-300">No spending data for this month</p>:<>
     <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[132px] mt-2 overflow-visible select-none">
      <defs>
       <linearGradient id="spendArea" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#2563eb" stopOpacity="0.34"/>
        <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.03"/>
       </linearGradient>
      </defs>
      {[0,0.5,1].map(t=>{const y=PT+usableH*(1-t);return <line key={t} x1={PX} y1={y} x2={W-PX} y2={y} stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3"/>})}
      {areaPath&&<path d={areaPath} fill="url(#spendArea)"/>}
      {pts.length>1&&<path d={linePath} fill="none" stroke="#2563eb" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="animate-line-draw"/>}
      {pts.map(p=>{
       const isPeak=peakEntry?.[0]===p.date;
       const isSel=activeEntry?.[0]===p.date;
       return <g key={p.date} className="cursor-pointer" onClick={e=>{e.stopPropagation();setSelectedDay(selectedDay===p.date?null:p.date)}}>
        <circle cx={p.x} cy={p.y} r="10" fill="transparent"/>
        {isPeak&&<circle cx={p.x} cy={p.y} r="7" fill="#f59e0b" fillOpacity="0.22"/>}
        <circle cx={p.x} cy={p.y} r={isPeak||isSel?4.2:2.8} fill={isPeak?'#f59e0b':isSel?'#1d4ed8':'#0ea5e9'} stroke="#fff" strokeWidth="1.5"/>
        {isPeak&&<text x={p.x} y={Math.max(10,p.y-9)} textAnchor="middle" className="fill-amber-600 dark:fill-amber-400 text-[9px] font-bold">{formatINR(p.value)}</text>}
        <text x={p.x} y={H-3} textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[8px]">{Number(p.date.slice(8))}</text>
       </g>;
      })}
     </svg>
     {activeEntry&&<div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 pt-1 border-t border-blue-100/80 dark:border-white/10"><span>Selected: <b className="text-slate-900 dark:text-white">{fmtDay(activeEntry[0])}</b></span><b className="text-slate-900 dark:text-white">{formatINR(activeEntry[1])}</b></div>}
    </>}
   </section>
   <section className="panel"><div className="flex items-center justify-between gap-2"><b className="text-sm text-slate-900 dark:text-white">30-day spending</b>{activeEntry&&<span className="text-xs text-slate-600 dark:text-slate-300">{fmtDay(activeEntry[0])}: <b className="text-slate-900 dark:text-white">{formatINR(activeEntry[1])}</b></span>}</div>{entries.length===0?<p className="py-8 text-center text-xs text-slate-600 dark:text-slate-300">No spending data for this month</p>:<div className="h-[136px] flex items-end gap-1.5 mt-3 overflow-x-auto pb-1">{entries.map(([date,value],idx)=>{const h=Math.max(12,Math.round((value/max)*100));const isSelected=activeEntry?.[0]===date;const isPeak=peakEntry?.[0]===date;const ratio=value/max;const barColor=isPeak?'bg-gradient-to-t from-rose-500 to-amber-400':isSelected?'bg-gradient-to-t from-blue-600 to-sky-400':ratio>=0.65?'bg-gradient-to-t from-blue-700 to-sky-400':ratio>=0.3?'bg-gradient-to-t from-sky-600 to-cyan-400':'bg-gradient-to-t from-sky-400 to-blue-300';return <button key={date} type="button" onClick={e=>{e.stopPropagation();setSelectedDay(selectedDay===date?null:date)}} title={`${date}: ${formatINR(value)}`} className="flex-1 h-full flex flex-col items-center justify-end gap-1 min-w-[10px] hover:opacity-90 active:scale-95 transition"><div className="w-full flex-1 flex items-end"><div className={`animate-bar-up w-full rounded-t transition-all ${barColor}`} style={{height:`${h}%`,animationDelay:`${Math.min(idx*18,240)}ms`}}/></div><span className="text-[9px] font-medium text-slate-600 dark:text-slate-300 leading-none">{Number(date.slice(8))}</span></button>})}</div>}</section>
   <section key={selectedDay||'month'} className="animate-item-in panel"><div className="flex items-center justify-between gap-2"><b className="text-sm text-slate-900 dark:text-white">{selectedDay?`${fmtDay(selectedDay)} expenses`:'Route breakdown (Month)'}</b><div className="flex items-center gap-2"><span className="text-xs font-semibold text-blue-600 dark:text-sky-400">{formatINR(selectedTotal)}</span>{selectedDay&&<button type="button" onClick={e=>{e.stopPropagation();setSelectedDay(null)}} className="text-[11px] font-semibold text-blue-600 dark:text-sky-400 hover:underline">Show all</button>}</div></div>{selectedNotes.length>0&&<p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">{selectedNotes.join(' · ')}</p>}<div className="mt-2 space-y-2">{sums.map(({c,value},idx)=>{const pct=value/maxSum*100;return <div key={c.id}><div className="flex justify-between text-xs mb-1"><span className="text-slate-800 dark:text-slate-100 font-medium">{c.shortLabel||c.label}</span><b className="text-slate-900 dark:text-white">{formatINR(value)}</b></div><div className="h-1.5 bg-blue-100/80 dark:bg-slate-800 rounded-full overflow-hidden"><div className="animate-bar-right h-full bg-gradient-to-r from-blue-600 to-sky-400 rounded-full" style={{width:`${pct}%`,animationDelay:`${idx*35}ms`}}/></div></div>})}{!sums.length&&<p className="text-xs text-slate-600 dark:text-slate-300">No route data</p>}</div></section>
  </div>}

  {(mode==='wallet'||mode==='both')&&<div key={`wal-${mode}`} className="animate-tab-in space-y-3">
   {mode==='both'&&<div className="pt-2"><div className="glass-pill"><Wallet size={14} className="text-blue-600 dark:text-sky-400"/><b className="text-xs uppercase tracking-wider text-slate-800 dark:text-sky-300">Wallet &amp; Savings</b></div></div>}
   <div className="grid grid-cols-2 gap-2">
    <div className="stat"><span>Total Inflow</span><b>{formatINR(animWIncome)}</b></div>
    <div className="stat"><span>Savings Rate</span><b className="text-emerald-600 dark:text-emerald-400">{wSaveRate}% <span className="text-xs font-normal text-slate-600 dark:text-slate-300">({formatINR(animWSaving)})</span></b></div>
   </div>
   <section className="panel space-y-2">
    <div className="flex items-center justify-between text-xs">
     <b className="text-sm text-slate-900 dark:text-white">Salary Allocation</b>
     <span className="text-slate-600 dark:text-slate-300">Bal <b className={wBalance<0?'text-rose-600 dark:text-red-400':'text-slate-900 dark:text-white'}>{formatINR(wBalance)}</b></span>
    </div>
    <div className="h-2.5 bg-blue-100/80 dark:bg-slate-800 rounded-full flex overflow-hidden">
     <div className="progress-shimmer h-full bg-gradient-to-r from-rose-500 to-red-400 transition-all duration-500" style={{width:`${wExpPct}%`}}/>
     <div className="progress-shimmer h-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-500" style={{width:`${wFamPct}%`}}/>
     <div className="progress-shimmer h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500" style={{width:`${wSavPct}%`}}/>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-600 dark:text-slate-300">
     <span>Expenses <b className="text-rose-600 dark:text-red-400">{formatINR(wExpense)} ({Math.round(wExpPct)}%)</b></span>
     <span>Family <b className="text-amber-600 dark:text-amber-400">{formatINR(wFamily)} ({Math.round(wFamPct)}%)</b></span>
     <span>Saved <b className="text-emerald-600 dark:text-emerald-400">{formatINR(wSaving)} ({wSaveRate}%)</b></span>
    </div>
   </section>

   <section className="panel">
    <div className="flex items-center justify-between gap-2">
     <b className="text-sm text-slate-900 dark:text-white">Wallet Daily Outflow</b>
     {wPeak&&<span className="rounded-full bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-700/60 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">Peak: {fmtDay(wPeak[0])} · {formatINR(wPeak[1])}</span>}
    </div>
    {wDaily.length===0?<p className="py-8 text-center text-xs text-slate-600 dark:text-slate-300">No wallet outflow recorded this month</p>:<div className="h-[136px] flex items-end gap-1.5 mt-3 overflow-x-auto pb-1">
     {wDaily.map(([date,value],idx)=>{
      const h=Math.max(12,Math.round((value/wMaxDay)*100));
      const isSel=selectedWalletDay===date;
      const isPeak=wPeak?.[0]===date;
      const barColor=isPeak?'bg-gradient-to-t from-rose-500 to-amber-400':isSel?'bg-gradient-to-t from-blue-600 to-sky-400':'bg-gradient-to-t from-blue-600 to-sky-400';
      return <button key={date} type="button" onClick={e=>{e.stopPropagation();setSelectedWalletDay(isSel?null:date)}} title={`${date}: ${formatINR(value)}`} className="flex-1 h-full flex flex-col items-center justify-end gap-1 min-w-[10px] hover:opacity-90 active:scale-95 transition">
       <div className="w-full flex-1 flex items-end"><div className={`animate-bar-up w-full rounded-t ${barColor}`} style={{height:`${h}%`,animationDelay:`${Math.min(idx*18,240)}ms`}}/></div>
       <span className="text-[9px] font-medium text-slate-600 dark:text-slate-300 leading-none">{Number(date.slice(8))}</span>
      </button>;
     })}
    </div>}
   </section>

   <section key={selectedWalletDay||'w-month'} className="animate-item-in panel">
    <div className="flex items-center justify-between gap-2">
     <b className="text-sm text-slate-900 dark:text-white">{selectedWalletDay?`${fmtDay(selectedWalletDay)} wallet`:'Category breakdown'}</b>
     {selectedWalletDay&&<button type="button" onClick={e=>{e.stopPropagation();setSelectedWalletDay(null)}} className="text-[11px] font-semibold text-blue-600 dark:text-sky-400 hover:underline">Show all</button>}
    </div>
    <div className="mt-2 space-y-2">
     {wCats.map((c,idx)=><div key={`${c.kind}-${c.cat}`}>
      <div className="flex justify-between text-xs mb-1"><span className="text-slate-800 dark:text-slate-100 font-medium">{c.cat} <span className="text-[10px] text-slate-600 dark:text-slate-300">({c.kind})</span></span><b className="text-slate-900 dark:text-white">{formatINR(c.total)}</b></div>
      <div className="h-1.5 bg-blue-100/80 dark:bg-slate-800 rounded-full overflow-hidden"><div className={`animate-bar-right h-full rounded-full ${c.kind==='saving'?'bg-gradient-to-r from-emerald-500 to-teal-400':c.kind==='family'?'bg-gradient-to-r from-amber-500 to-orange-400':'bg-gradient-to-r from-rose-500 to-amber-400'}`} style={{width:`${(c.total/wCatMax)*100}%`,animationDelay:`${idx*35}ms`}}/></div>
     </div>)}
     {!wCats.length&&<p className="text-xs text-slate-600 dark:text-slate-300">No wallet category data</p>}
    </div>
    {wAccs.length>0&&<div className="mt-3 pt-2 border-t border-blue-100/80 dark:border-white/10 flex flex-wrap gap-1.5">
     {wAccs.map(([acc,val])=><span key={acc} className="rounded-lg border border-blue-100/80 dark:border-blue-400/15 bg-blue-50/75 dark:bg-blue-950/25 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200">{acc}: <b className="text-slate-900 dark:text-white">{formatINR(val)}</b></span>)}
    </div>}
   </section>
  </div>}
 </div>
}

function ColumnSettings({store,setStore,notify}:{store:Store;setStore:(updater:(s:Store)=>Store)=>void;notify:(m:string,t?:'success'|'error'|'info')=>void}){
 const [newLabel,setNewLabel]=useState('');
 const [newFare,setNewFare]=useState('');
 const [dragId,setDragId]=useState<string|null>(null);
 function addRoute(){
  const label=newLabel.trim();
  if(!label){notify('Route name cannot be empty','error');return}
  if(store.schema.columns.some(c=>c.label.toLowerCase()===label.toLowerCase())){notify('A route with this name already exists','error');return}
  const fare=Math.max(0,Number(newFare)||0);
  const schema={...store.schema,columns:[...store.schema.columns,{id:uid(),label,defaultFare:fare}]};
  setStore(s=>updateSchema(s,schema));
  setNewLabel('');setNewFare('');
  notify('Route added');
 }
 function move(idx:number,dir:-1|1){
  const target=idx+dir;
  if(target<0||target>=store.schema.columns.length)return;
  const cols=store.schema.columns.slice();
  [cols[idx],cols[target]]=[cols[target],cols[idx]];
  setStore(s=>updateSchema(s,{...store.schema,columns:cols}));
 }
 function reorder(fromId:string,toId:string){
  if(fromId===toId)return;
  const cols=store.schema.columns.slice();
  const fromIdx=cols.findIndex(c=>c.id===fromId);
  const toIdx=cols.findIndex(c=>c.id===toId);
  if(fromIdx<0||toIdx<0)return;
  const [item]=cols.splice(fromIdx,1);
  cols.splice(toIdx,0,item);
  setStore(s=>updateSchema(s,{...store.schema,columns:cols}));
 }
 function toggleHidden(id:string,hidden?:boolean){
  const used=Object.values(store.months).some(m=>m.rows.some(r=>r.columnId===id));
  const schema={...store.schema,columns:store.schema.columns.map(c=>c.id===id?{...c,hidden:!hidden}:c)};
  setStore(s=>updateSchema(s,schema));
  notify(!hidden?(used?'Route hidden; past entries remain':'Route hidden'):'Route visible','info');
 }
 function remove(id:string){
  if(store.schema.columns.length<=1){notify('At least one route is required','error');return}
  const used=Object.values(store.months).some(m=>m.rows.some(r=>r.columnId===id));
  if(used&&!confirm('This route has existing entries. Delete the route and its entries?'))return;
  const schema={...store.schema,columns:store.schema.columns.filter(c=>c.id!==id)};
  setStore(s=>updateSchema(s,schema));
  notify('Route deleted');
 }
 return <section className="panel"><b className="text-sm text-slate-900 dark:text-white">Routes</b><p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">Drag or use arrows to reorder. Hide to keep past entries, or delete to remove.</p><div className="mt-2 space-y-1.5">{store.schema.columns.map((c,idx)=><div key={c.id} draggable onDragStart={()=>setDragId(c.id)} onDragOver={e=>e.preventDefault()} onDrop={()=>{if(dragId)reorder(dragId,c.id);setDragId(null)}} onDragEnd={()=>setDragId(null)} className={`flex items-center gap-1 rounded-xl border border-blue-100/80 dark:border-blue-400/15 bg-blue-50/35 dark:bg-white/[0.02] p-1 ${c.hidden?'opacity-50':''} ${dragId===c.id?'ring-2 ring-blue-500 bg-blue-50/70 dark:bg-blue-950/30':''}`}>
  <span className="cursor-grab text-slate-500 dark:text-slate-400 px-0.5 hidden sm:inline-flex" title="Drag to reorder"><GripVertical size={14}/></span>
  <div className="flex flex-col">
   <button type="button" onClick={()=>move(idx,-1)} disabled={idx===0} aria-label="Move route up" className="p-0.5 text-slate-500 dark:text-slate-400 hover:text-blue-600 disabled:opacity-25"><ArrowUp size={12}/></button>
   <button type="button" onClick={()=>move(idx,1)} disabled={idx===store.schema.columns.length-1} aria-label="Move route down" className="p-0.5 text-slate-500 dark:text-slate-400 hover:text-blue-600 disabled:opacity-25"><ArrowDown size={12}/></button>
  </div>
  <input aria-label="Route label" value={c.label} onChange={e=>{const schema={...store.schema,columns:store.schema.columns.map(x=>x.id===c.id?{...x,label:e.target.value}:x)};setStore(s=>updateSchema(s,schema))}} className="input-base flex-1 min-w-0 py-1.5 px-2"/>
  <input aria-label="Default fare" type="number" min="0" value={c.defaultFare||''} placeholder="₹" onChange={e=>{const schema={...store.schema,columns:store.schema.columns.map(x=>x.id===c.id?{...x,defaultFare:Number(e.target.value)||0}:x)};setStore(s=>updateSchema(s,schema))}} className="input-base !w-14 py-1.5 px-1.5 text-center"/>
  <button type="button" aria-label={c.hidden?'Show route':'Hide route'} title={c.hidden?'Show route':'Hide route'} onClick={()=>toggleHidden(c.id,c.hidden)} className="icon-btn !min-h-[34px] !min-w-[30px]">{c.hidden?<EyeOff size={15}/>:<Eye size={15}/>}</button>
  <button type="button" aria-label="Delete route" title="Delete route" onClick={()=>remove(c.id)} className="icon-btn !min-h-[34px] !min-w-[30px] text-rose-500 dark:text-red-400"><Trash2 size={15}/></button>
 </div>)}<div className="flex items-center gap-1 pt-2 border-t border-blue-100/80 dark:border-white/10"><input aria-label="New route name" value={newLabel} onChange={e=>setNewLabel(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addRoute()}}} placeholder="New route name…" className="input-base flex-1 min-w-0 py-1.5"/><input aria-label="New route default fare" type="number" min="0" value={newFare} onChange={e=>setNewFare(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addRoute()}}} placeholder="Fare" className="input-base !w-16 py-1.5 px-2 text-center"/><button type="button" onClick={addRoute} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-xs font-semibold hover:from-blue-500 hover:to-sky-400 shrink-0"><Plus size={14}/>Add</button></div></div></section>
}

function shouldBackupNudge(){const last=localStorage.getItem(LS_LAST_BACKUP);if(!last)return true;return Date.now()-Number(last)>30*86400000}
function exportJSON(store:Store,_setStore:(u:(s:Store)=>Store)=>void,notify:(m:string,t?:'success'|'error'|'info')=>void){downloadFile(`expense-backup-${todayISO()}.json`,JSON.stringify(store,null,2),'application/json');localStorage.setItem(LS_LAST_BACKUP,String(Date.now()));notify('JSON backup exported')}
function importJSON(setStore:(u:(s:Store)=>Store)=>void,notify:(m:string,t?:'success'|'error'|'info')=>void){const input=document.createElement('input');input.type='file';input.accept='application/json';input.onchange=()=>{const file=input.files?.[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const parsed=JSON.parse(String(reader.result)) as Store;if(!parsed.months||typeof parsed.months!=='object'||!parsed.schema)throw new Error();const replace=confirm('Replace existing data? Cancel to merge.');setStore(s=>replace?parsed:mergeStores(s,parsed));notify('Backup imported')}catch{notify('Invalid JSON backup','error')}};reader.readAsText(file)};input.click()}
function mergeStores(base:Store,incoming:Store):Store{const months={...base.months};for(const [key,m] of Object.entries(incoming.months)){const existing=months[key]?.rows||[];months[key]={...m,rows:[...existing,...m.rows.filter(r=>!existing.some(x=>x.id===r.id))]}}return {...base,months,schema:incoming.schema||base.schema}}

function loadDailyCheckInTimes():string[]{
  try{
    const raw=localStorage.getItem('bet-daily-checkin-times');
    if(raw){
      const parsed=JSON.parse(raw);
      if(Array.isArray(parsed)&&parsed.length>0){
        return normalizeDailyTimesList(parsed.map(String));
      }
    }
  }catch{/* ignore */}
  const single=localStorage.getItem('bet-daily-checkin-time');
  return [parseDailyTime(single||'20:30').normalized];
}

export default function App(){return <ToastProvider><Tracker/></ToastProvider>}
