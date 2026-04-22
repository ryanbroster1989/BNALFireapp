/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import { LayoutDashboard, Users, Flame, ShieldAlert, GraduationCap, Clock, MapPin, Radio, LogIn, LogOut } from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut, User } from 'firebase/auth';
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';
import Dashboard from './components/Dashboard';
import Equipment from './components/Equipment';
import Training from './components/Training';
import IncidentLogger from './components/IncidentLogger';
import StaffRota from './components/StaffRota';
import Alerts from './components/Alerts';
import StaffAvailability from './components/StaffAvailability';
import ThemeSettings from './components/ThemeSettings';
import TrainingReminderSystem from './components/TrainingReminderSystem';
import AdminDashboard from './components/AdminDashboard';

export default function App() {
  const [currentView, setCurrentView] = useState('dashboard');
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const ukTime = currentTime.toLocaleTimeString('en-GB', { 
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false 
  });
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const isAdmin = user?.email?.toLowerCase() === 'ryanbroster1989@gmail.com';

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setUser(user);
      setIsAuthReady(true);

      if (user) {
        // Save user info to Firestore
        const userRef = doc(db, 'users', user.uid);
        const userSnap = await getDoc(userRef);

        if (!userSnap.exists()) {
          await setDoc(userRef, {
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            photoURL: user.photoURL,
            createdAt: serverTimestamp(),
            lastLogin: serverTimestamp(),
            assignedPersonnelId: null // To be linked by admin
          });
        } else {
          await setDoc(userRef, {
            lastLogin: serverTimestamp(),
            displayName: user.displayName,
            photoURL: user.photoURL,
          }, { merge: true });
        }
      }
    });
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error('Login failed:', error);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Logout failed:', error);
    }
  };

  const renderView = () => {
    if (!user) return null;
    switch (currentView) {
      case 'dashboard': return <Dashboard onNavigate={setCurrentView} isAdmin={isAdmin} />;
      case 'equipment': return <Equipment />;
      case 'training': return <Training isAdmin={isAdmin} />;
      case 'incidents': return <IncidentLogger isAdmin={isAdmin} />;
      case 'roster': return <StaffRota isAdmin={isAdmin} />;
      case 'availability': return <StaffAvailability />;
      case 'alerts': return <Alerts />;
      case 'admin': return <AdminDashboard />;
      default: return <Dashboard onNavigate={setCurrentView} isAdmin={isAdmin} />;
    }
  };

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Flame className="w-12 h-12 text-primary animate-pulse" />
          <p className="text-xs font-black uppercase tracking-[0.3em] text-on-surface-variant">Initializing Fire Command...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="card max-w-md w-full p-8 rounded-2xl space-y-8 text-center border-t-4 border-primary">
          <div className="flex flex-col items-center gap-4">
            <div className="w-16 h-16 bg-surface-high rounded-2xl flex items-center justify-center border border-white/10 shadow-xl">
              <Flame className="text-primary w-10 h-10" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-on-surface uppercase tracking-tighter">Fire Command</h1>
              <p className="text-xs text-on-surface-variant uppercase tracking-widest font-bold">Secure Access</p>
            </div>
          </div>

          <div className="space-y-4">
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Authorized staff only. Please sign in with your district credentials to access the command center.
            </p>
            <button 
              onClick={handleLogin}
              className="w-full flex items-center justify-center gap-3 bg-primary text-white py-4 rounded-xl font-black uppercase tracking-widest hover:bg-primary/90 transition-all shadow-lg shadow-primary/20 group"
            >
              <LogIn className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
              Sign In with Google
            </button>
          </div>

          <div className="pt-6 border-t border-surface-high flex items-center justify-center gap-6 text-[10px] font-black uppercase tracking-widest text-on-surface-variant">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-3 h-3" />
              <span>Encrypted</span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="w-3 h-3" />
              <span>Audit Log Active</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'roster', label: 'Rota', icon: Users },
    { id: 'availability', label: 'Availability', icon: Clock },
    { id: 'incidents', label: 'Incidents', icon: Flame },
    { id: 'equipment', label: 'Kit', icon: ShieldAlert },
    { id: 'training', label: 'Training', icon: GraduationCap },
    { id: 'alerts', label: 'Alerts', icon: Radio },
  ];

  const filteredNavItems = isAdmin 
    ? [...navItems, { id: 'admin', label: 'Admin', icon: ShieldAlert }]
    : navItems;

  return (
    <div className="min-h-screen bg-background text-on-surface font-sans selection:bg-primary selection:text-white">
      <TrainingReminderSystem />
      {/* Top Header */}
      <header className="border-b border-surface-high bg-background/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-primary/10 rounded flex items-center justify-center border border-primary/20 overflow-hidden">
              <img 
                src="https://images.unsplash.com/photo-1574689049868-e94ed5301745?auto=format&fit=crop&q=80&w=100&h=100" 
                alt="BNAL FIRE" 
                className="w-full h-full object-cover brightness-110 contrast-125" 
                referrerPolicy="no-referrer" 
              />
            </div>
            <div>
              <h1 className="text-lg font-black text-on-surface uppercase tracking-tighter leading-none">Fire Command</h1>
            </div>
          </div>

          {/* Top Menu */}
          <nav className="hidden md:flex items-center gap-1">
            {filteredNavItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setCurrentView(item.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-md transition-all duration-200 uppercase text-xs font-bold tracking-wider ${
                  currentView === item.id
                    ? 'bg-primary text-white shadow-lg shadow-primary/20'
                    : 'text-on-surface-variant hover:bg-surface-high hover:text-on-surface'
                }`}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            {isAdmin && (
              <div className="hidden sm:flex items-center gap-2 px-3 py-1 bg-yellow-500/10 border border-yellow-500/20 rounded-full">
                <ShieldAlert className="w-3 h-3 text-yellow-600" />
                <span className="text-[9px] font-black text-yellow-700 uppercase tracking-widest">Admin Mode</span>
              </div>
            )}
            <div className="flex items-center gap-2 px-3 py-1 bg-primary/10 border border-primary/20 rounded-full">
              <div className="w-2 h-2 bg-primary rounded-full animate-pulse" />
              <span className="text-[10px] font-black text-primary uppercase tracking-widest">Live Feed</span>
            </div>
            <button 
              onClick={handleLogout}
              className="w-8 h-8 rounded-full bg-surface-high flex items-center justify-center hover:bg-primary/10 hover:text-primary transition-colors border border-white/5 group"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4 text-on-surface-variant group-hover:text-primary" />
            </button>
          </div>
        </div>
      </header>

      {/* System Status Bar */}
      <div className="bg-surface border-b border-surface-high py-2">
        <div className="max-w-7xl mx-auto px-4 flex flex-wrap items-center gap-8 text-[10px] uppercase font-bold tracking-widest text-on-surface-variant">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 bg-green-500 rounded-full" />
            <span>System Operational</span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <Clock className="w-3 h-3" />
            <span>{ukTime} GMT/BST</span>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto p-4 md:p-6 pb-24 md:pb-6">
        {renderView()}
      </main>

      {/* Mobile Nav (Bottom) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-surface border-t border-surface-high flex justify-around p-2 z-50">
        {filteredNavItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setCurrentView(item.id)}
            className={`flex flex-col items-center gap-1 p-2 rounded-lg transition-colors ${
              currentView === item.id ? 'text-primary' : 'text-on-surface-variant'
            }`}
          >
            <item.icon className="w-5 h-5" />
            <span className="text-[8px] uppercase font-bold tracking-tighter">{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
