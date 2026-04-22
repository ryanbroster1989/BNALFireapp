import React, { useState, useEffect, useMemo } from 'react';
import { collection, onSnapshot, query, where, orderBy, addDoc, doc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, auth } from '../firebase';
import { Users, Flame, ShieldAlert, GraduationCap, ChevronRight, Activity, Clock, Radio, Send, Info, AlertCircle as AlertIcon, LogIn, LogOut, UserCheck } from 'lucide-react';
import { differenceInDays, startOfDay, isWithinInterval, setHours, setMinutes, subDays, format } from 'date-fns';

interface DashboardProps {
  onNavigate: (view: string) => void;
  isAdmin: boolean;
}

export default function Dashboard({ onNavigate, isAdmin }: DashboardProps) {
  const [stats, setStats] = useState({
    incidents: 0,
    staffOnDuty: 0,
    staffTotal: 0,
    kitReady: 0,
    kitTotal: 0,
    trainingCompliant: 0,
    trainingTotal: 0,
  });
  const [activeAlerts, setActiveAlerts] = useState<any[]>([]);
  const [unassignedCount, setUnassignedCount] = useState(0);
  const [myPersonnelRecord, setMyPersonnelRecord] = useState<any>(null);
  const [myTraining, setMyTraining] = useState<any[]>([]);
  const [personnel, setPersonnel] = useState<any[]>([]);
  const [pagerMessage, setPagerMessage] = useState('');
  const [pagerUrgent, setPagerUrgent] = useState(false);
  const [isSendingPager, setIsSendingPager] = useState(false);
  const [pagerStatus, setPagerStatus] = useState<{ type: 'success' | 'error', text: string } | null>(null);

  useEffect(() => {
    if (!auth.currentUser) return;

    const unsubIncidents = onSnapshot(collection(db, 'incidents'), (snapshot) => {
      setStats(prev => ({ ...prev, incidents: snapshot.size }));
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'incidents'));

    const unsubPersonnel = onSnapshot(collection(db, 'personnel'), (snapshot) => {
      const allPersonnel = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
      
      // Calculate active duty count based on LIVE shift rules + manual bookings
      const now = new Date();
      const currentActiveWatch = activeWatch; // Derived from useMemo above
      const currentDayStaffOn = shiftInfo.dayStaff;

      const onDutyCount = allPersonnel.filter(member => {
        if (member.isBookedOn) return true;
        if (member.status === 'Dispatched' || member.status === 'Standby') return true;
        if (member.watch === 'Day' && currentDayStaffOn) return true;
        if (member.watch === currentActiveWatch) return true;
        // Also fallback to the DB status if it's manually set to On Duty
        return member.status === 'On Duty';
      }).length;

      setStats(prev => ({ ...prev, staffOnDuty: onDutyCount, staffTotal: snapshot.size }));
      setPersonnel(allPersonnel);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'personnel'));

    const unsubEquipment = onSnapshot(collection(db, 'equipment'), (snapshot) => {
      const ready = snapshot.docs.filter(doc => doc.data().status === 'Operational').length;
      setStats(prev => ({ ...prev, kitReady: ready, kitTotal: snapshot.size }));
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'equipment'));

    const unsubAlerts = onSnapshot(
      query(collection(db, 'alerts'), where('active', '==', true), orderBy('timestamp', 'desc')),
      (snapshot) => {
        setActiveAlerts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'alerts')
    );

    const unsubUsers = onSnapshot(collection(db, 'users'), (snapshot) => {
      const unassigned = snapshot.docs.filter(doc => !doc.data().assignedPersonnelId).length;
      setUnassignedCount(unassigned);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'users'));

    const unsubTraining = onSnapshot(collection(db, 'training'), (snapshot) => {
      const compliant = snapshot.docs.filter(doc => doc.data().status === 'Valid').length;
      setStats(prev => ({ ...prev, trainingCompliant: compliant, trainingTotal: snapshot.size }));
      
      if (auth.currentUser) {
        // We'll filter this once we have the personnel record name
      }
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'training'));

    const unsubMyPersonnel = onSnapshot(
      query(collection(db, 'personnel'), where('uid', '==', auth.currentUser.uid)),
      (snapshot) => {
        if (!snapshot.empty) {
          const record = { id: snapshot.docs[0].id, ...snapshot.docs[0].data() };
          setMyPersonnelRecord(record);
        } else {
          setMyPersonnelRecord(null);
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'personnel')
    );

    return () => {
      unsubIncidents();
      unsubPersonnel();
      unsubEquipment();
      unsubTraining();
      unsubAlerts();
      unsubMyPersonnel();
      unsubUsers();
    };
  }, [auth.currentUser]);

  useEffect(() => {
    if (myPersonnelRecord) {
      const unsubMyTraining = onSnapshot(
        query(collection(db, 'training'), where('staffName', '==', myPersonnelRecord.name)),
        (snapshot) => {
          setMyTraining(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'training')
      );
      return () => unsubMyTraining();
    }
  }, [myPersonnelRecord]);

  const kitReadiness = stats.kitTotal > 0 
    ? Math.round((stats.kitReady / stats.kitTotal) * 100) 
    : 0;

  const trainingCompliance = stats.trainingTotal > 0 
    ? Math.round((stats.trainingCompliant / stats.trainingTotal) * 100) 
    : 0;

  const quickLinks = useMemo(() => {
    const links = [
      { id: 'roster', label: 'Staff Rota', icon: Users, description: 'Manage crew and shifts' },
      { id: 'availability', label: 'Staff Availability', icon: Clock, description: 'Visualize watch rotation' },
      { id: 'incidents', label: 'Incident Logger', icon: Flame, description: 'Log and track responses' },
      { id: 'equipment', label: 'Kit & Equipment', icon: ShieldAlert, description: 'Asset readiness and defects' },
    ];

    if (myPersonnelRecord) {
      links.unshift({ 
        id: 'my-profile', 
        label: 'My Duty Profile', 
        icon: ShieldAlert, 
        description: `Status: ${myPersonnelRecord.status}` 
      });
    }

    if (isAdmin) {
      links.push({ 
        id: 'admin', 
        label: 'Admin Panel', 
        icon: ShieldAlert, 
        description: 'User authorization & system' 
      });
    }

    return links;
  }, [myPersonnelRecord, isAdmin]);

  const activeWatch = useMemo(() => {
    const now = new Date();
    const ROTATION_START = new Date(2026, 3, 11); // April 11, 2026
    const watches = ['A', 'B', 'C', 'D'] as const;
    const offsets = { 'B': 0, 'A': 2, 'C': 4, 'D': 6 };

    const getStatus = (date: Date, watch: 'A' | 'B' | 'C' | 'D') => {
      const diff = differenceInDays(startOfDay(date), startOfDay(ROTATION_START));
      const cycleDay = ((diff % 8) + 8) % 8;
      const watchDay = (cycleDay - offsets[watch] + 8) % 8;
      if (watchDay === 0 || watchDay === 1) return 'Day';
      if (watchDay === 2 || watchDay === 3) return 'Night';
      return 'Off';
    };

    // Check Day Shift (06:00 - 18:00)
    const dayIntervalStart = setHours(setMinutes(now, 0), 6);
    const dayIntervalEnd = setHours(setMinutes(now, 0), 18);
    if (now >= dayIntervalStart && now < dayIntervalEnd) {
      return watches.find(w => getStatus(now, w) === 'Day') || 'None';
    }

    // Check Night Shift (18:00 - 06:00)
    const nightStart = setHours(setMinutes(now, 0), 18);
    const nightEnd = setHours(setMinutes(now, 0), 6);
    
    // If it's between 18:00 and midnight
    if (now >= nightStart) {
      return watches.find(w => getStatus(now, w) === 'Night') || 'None';
    }
    // If it's between midnight and 06:00
    if (now < nightEnd) {
      return watches.find(w => getStatus(subDays(now, 1), w) === 'Night') || 'None';
    }

    return 'None';
  }, []);

  const shiftInfo = useMemo(() => {
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 is Sunday, 1-5 is Mon-Fri
    const hours = now.getHours();
    const mins = now.getMinutes();
    
    const isDayStaffTime = (hours > 8 || (hours === 8 && mins >= 0)) && (hours < 16 || (hours === 16 && mins <= 30));
    const isDayStaffOn = dayOfWeek >= 1 && dayOfWeek <= 5 && isDayStaffTime;
    
    return {
      watch: activeWatch,
      dayStaff: isDayStaffOn
    };
  }, [activeWatch]);

  // Auto-status Management Effect
  useEffect(() => {
    if (!myPersonnelRecord) return;

    const checkAndSyncStatus = async () => {
      let expectedStatus: 'On Duty' | 'Off Duty' = 'Off Duty';
      
      // Determine expected status based on shift rules
      if (myPersonnelRecord.watch === 'Day') {
        if (shiftInfo.dayStaff) expectedStatus = 'On Duty';
      } else if (myPersonnelRecord.watch === shiftInfo.watch) {
        expectedStatus = 'On Duty';
      }

      // If they are manually "Booked On", they stay "On Duty"
      if (myPersonnelRecord.isBookedOn) {
        expectedStatus = 'On Duty';
      }

      // If database status is different from expected (and not manually Dispatched/Standby which are priority)
      if (myPersonnelRecord.status !== expectedStatus && 
          myPersonnelRecord.status !== 'Dispatched' && 
          myPersonnelRecord.status !== 'Standby') {
        
        try {
          await updateDoc(doc(db, 'personnel', myPersonnelRecord.id), {
            status: expectedStatus,
            // If they were manually booked on but shift should be over, we can clear it if it's past a certain logic
            // but for now we trust isBookedOn until they Book Off.
          });
        } catch (error) {
          console.error('Failed to sync duty status:', error);
        }
      }
    };

    checkAndSyncStatus();
  }, [myPersonnelRecord, shiftInfo]);

  const handleBookOnChange = async (bookOn: boolean) => {
    if (!myPersonnelRecord) return;
    try {
      await updateDoc(doc(db, 'personnel', myPersonnelRecord.id), {
        isBookedOn: bookOn,
        status: bookOn ? 'On Duty' : 'Off Duty'
      });
      
      // Also log to history
      await addDoc(collection(db, 'staffHistory'), {
        staffId: myPersonnelRecord.id,
        staffName: myPersonnelRecord.name,
        type: 'Status Change',
        oldValue: myPersonnelRecord.status,
        newValue: bookOn ? 'On Duty (Manual Booking)' : 'Off Duty',
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      console.error('Failed to update booking status:', error);
    }
  };

  const handleSendPager = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pagerMessage.trim() || !auth.currentUser) return;

    setIsSendingPager(true);
    setPagerStatus(null);

    try {
      // Create the alert
      await addDoc(collection(db, 'alerts'), {
        title: pagerUrgent ? 'URGENT BROADCAST' : 'INFORMATION BROADCAST',
        message: pagerMessage,
        severity: pagerUrgent ? 'Critical' : 'Low',
        timestamp: new Date().toISOString(),
        active: true,
        type: 'pager',
        sender: auth.currentUser.displayName || auth.currentUser.email,
        target: 'On Duty Staff'
      });

      setPagerStatus({ type: 'success', text: 'Broadcast sent to all on-duty personnel.' });
      setPagerMessage('');
      setTimeout(() => setPagerStatus(null), 3000);
    } catch (error) {
      console.error('Pager failed:', error);
      setPagerStatus({ type: 'error', text: 'Failed to send broadcast.' });
    } finally {
      setIsSendingPager(false);
    }
  };

  const handleQuickLinkClick = (id: string) => {
    if (id === 'my-profile') {
      const element = document.getElementById('my-duty-profile');
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        element.classList.add('ring-4', 'ring-primary', 'ring-offset-8', 'ring-offset-background', 'scale-[1.01]');
        setTimeout(() => {
          element.classList.remove('ring-4', 'ring-primary', 'ring-offset-8', 'ring-offset-background', 'scale-[1.01]');
        }, 2000);
      }
      return;
    }
    onNavigate(id);
  };

  return (
    <div className="space-y-6 md:space-y-8">
      <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl md:text-3xl font-black text-on-surface uppercase tracking-tight">Command Center Overview</h2>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-widest">Live System Telemetry Active</p>
          </div>
        </div>
        
        {/* Admin Notifications */}
      {isAdmin && unassignedCount > 0 && (
        <div className="animate-in fade-in slide-in-from-top-4 duration-500">
          <button 
            onClick={() => onNavigate('admin')}
            className="w-full flex items-center justify-between p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-xl hover:bg-yellow-500/20 transition-all group"
          >
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 bg-yellow-500/20 rounded-full flex items-center justify-center">
                <ShieldAlert className="w-5 h-5 text-yellow-600" />
              </div>
              <div className="text-left">
                <p className="text-sm font-black uppercase tracking-tight text-yellow-700">Administrative Action Required</p>
                <p className="text-[10px] text-yellow-600 font-bold uppercase tracking-widest">
                  {unassignedCount} User{unassignedCount !== 1 ? 's' : ''} waiting for profile authorization
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-yellow-700">
              <span className="text-[10px] font-black uppercase tracking-widest">Open Admin Panel</span>
              <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </div>
          </button>
        </div>
      )}

      {/* Quick Actions Bar - Moved to Top for Maximum Visibility */}
        <div className="flex flex-wrap gap-2 animate-in fade-in slide-in-from-right-4 duration-500">
          {myPersonnelRecord ? (
            <button
              onClick={() => handleQuickLinkClick('my-profile')}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-full hover:bg-primary/90 transition-all group shadow-lg shadow-primary/20 border border-white/10"
            >
              <ShieldAlert className="w-3 h-3 text-white group-hover:scale-110 transition-transform" />
              <span className="text-[10px] font-black uppercase tracking-widest">Jump to My Profile</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 px-4 py-2 bg-surface-high rounded-full border border-dashed border-white/10 opacity-60">
              <ShieldAlert className="w-3 h-3 text-on-surface-variant" />
              <span className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant italic">Profile Link Pending</span>
            </div>
          )}
          <button
            onClick={() => onNavigate('incidents')}
            className="flex items-center gap-2 px-4 py-2 bg-surface-high rounded-full border border-white/5 hover:bg-primary/10 hover:border-primary/20 transition-all group shadow-lg shadow-black/20"
          >
            <Flame className="w-3 h-3 text-primary group-hover:scale-110 transition-transform" />
            <span className="text-[10px] font-black uppercase tracking-widest">Log Incident</span>
          </button>
        </div>

        <div className="text-left sm:text-right">
          <p className="text-xs text-on-surface-variant font-bold uppercase tracking-widest">
            {shiftInfo.watch !== 'None' ? `${shiftInfo.watch}-Watch Active` : 'Changeover Period'}
            {shiftInfo.dayStaff && ' • Day Staff On Duty'}
          </p>
          <p className="text-[10px] text-primary font-black uppercase tracking-widest mt-1">
            {format(new Date(), 'EEEE do MMMM')}
          </p>
        </div>
      </div>
      
      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        <div className="card p-6 rounded-lg border-l-4 border-primary group hover:bg-surface-high transition-colors cursor-default relative overflow-hidden">
          <div className="absolute top-4 right-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <Flame className="w-12 h-12" />
          </div>
          <p className="text-on-surface-variant text-[10px] uppercase tracking-widest font-bold">Incidents Logged</p>
          <div className="flex items-baseline gap-2 mt-2">
            <p className="text-4xl font-black">{stats.incidents}</p>
            <Activity className="w-4 h-4 text-primary animate-pulse" />
          </div>
        </div>

        <div className="card p-6 rounded-lg border-l-4 border-primary group hover:bg-surface-high transition-colors cursor-default relative overflow-hidden">
          <div className="absolute top-4 right-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <Users className="w-12 h-12" />
          </div>
          <div className="flex justify-between items-start">
            <p className="text-on-surface-variant text-[10px] uppercase tracking-widest font-bold">Staff On Duty</p>
            <div className="flex items-center gap-1 px-2 py-0.5 bg-green-500/10 rounded-full">
              <div className="w-1 h-1 bg-green-500 rounded-full animate-pulse" />
              <span className="text-[8px] font-black text-green-500 uppercase tracking-tighter">Real-time</span>
            </div>
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <p className="text-4xl font-black">{stats.staffOnDuty}</p>
            <span className="text-on-surface-variant text-xs font-bold">/ {stats.staffTotal}</span>
          </div>
        </div>

        <div className="card p-6 rounded-lg border-l-4 border-primary group hover:bg-surface-high transition-colors cursor-default relative overflow-hidden">
          <div className="absolute top-4 right-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <ShieldAlert className="w-12 h-12" />
          </div>
          <div className="flex justify-between items-start">
            <p className="text-on-surface-variant text-[10px] uppercase tracking-widest font-bold">Kit Readiness</p>
            <div className="flex items-center gap-1 px-2 py-0.5 bg-blue-500/10 rounded-full">
              <div className="w-1 h-1 bg-blue-500 rounded-full animate-pulse" />
              <span className="text-[8px] font-black text-blue-500 uppercase tracking-tighter">Syncing</span>
            </div>
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <p className="text-4xl font-black">{kitReadiness}%</p>
            <span className="text-on-surface-variant text-xs font-bold">{stats.kitReady} Active</span>
          </div>
        </div>

        <div className="card p-6 rounded-lg border-l-4 border-primary group hover:bg-surface-high transition-colors cursor-default relative overflow-hidden">
          <div className="absolute top-4 right-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <GraduationCap className="w-12 h-12" />
          </div>
          <p className="text-on-surface-variant text-[10px] uppercase tracking-widest font-bold">Training Compliance</p>
          <div className="flex items-baseline gap-2 mt-2">
            <p className="text-4xl font-black">{trainingCompliance}%</p>
            <span className="text-on-surface-variant text-xs font-bold">{stats.trainingCompliant} Valid</span>
          </div>
        </div>
      </div>

      {myPersonnelRecord && (
        <div id="my-duty-profile" className="animate-in fade-in slide-in-from-bottom-4 duration-700 transition-all">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-primary/10 rounded-lg flex items-center justify-center">
                <ShieldAlert className="w-4 h-4 text-primary" />
              </div>
              <h3 className="text-xs font-black text-on-surface-variant uppercase tracking-[0.2em]">My Duty Profile</h3>
            </div>
            <div className="px-3 py-1 bg-surface-high rounded-full border border-white/5">
              <p className="text-[10px] font-black uppercase text-on-surface-variant">Linked Account: {myPersonnelRecord.name}</p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="card p-5 rounded-xl border-l-4 border-green-500 bg-green-500/5 relative group">
              <p className="text-[10px] font-black uppercase text-on-surface-variant mb-1">Current Status</p>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full animate-pulse ${
                    myPersonnelRecord.status === 'On Duty' ? 'bg-green-500' : 'bg-on-surface-variant'
                  }`} />
                  <p className="text-lg font-black uppercase">{myPersonnelRecord.status}</p>
                </div>
                
                {/* Book On/Off Button */}
                <button
                  onClick={() => handleBookOnChange(!myPersonnelRecord.isBookedOn)}
                  className={`flex items-center gap-2 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${
                    myPersonnelRecord.isBookedOn 
                      ? 'bg-primary text-white shadow-lg shadow-primary/20' 
                      : 'bg-surface-high text-on-surface-variant hover:bg-primary/10 hover:text-primary border border-white/5'
                  }`}
                >
                  {myPersonnelRecord.isBookedOn ? (
                    <>
                      <LogOut className="w-3 h-3" />
                      Book Off
                    </>
                  ) : (
                    <>
                      <LogIn className="w-3 h-3" />
                      Book On
                    </>
                  )}
                </button>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <p className="text-[10px] text-on-surface-variant font-bold">Watch {myPersonnelRecord.watch}</p>
                {myPersonnelRecord.isBookedOn && (
                  <span className="text-[8px] bg-primary/20 text-primary px-1.5 py-0.5 rounded-full font-black uppercase tracking-tighter">Extra Shift Active</span>
                )}
              </div>
            </div>

            <div className="card p-5 rounded-xl border-l-4 border-primary bg-primary/5">
              <p className="text-[10px] font-black uppercase text-on-surface-variant mb-1">Current Assignment</p>
              <p className="text-lg font-black uppercase truncate">{myPersonnelRecord.assignment || 'Unassigned'}</p>
              <p className="text-[10px] text-on-surface-variant font-bold mt-1">{myPersonnelRecord.vehicle || 'No Vehicle Assigned'}</p>
            </div>

            <div className="card p-5 rounded-xl border-l-4 border-blue-500 bg-blue-500/5">
              <p className="text-[10px] font-black uppercase text-on-surface-variant mb-1">Training Compliance</p>
              <div className="flex items-center justify-between">
                <p className="text-lg font-black uppercase">
                  {myTraining.filter(t => t.status === 'Valid').length} / {myTraining.length}
                </p>
                <button 
                  onClick={() => onNavigate('training')}
                  className="text-[10px] font-black text-blue-500 uppercase tracking-widest hover:underline"
                >
                  Details
                </button>
              </div>
              <p className="text-[10px] text-on-surface-variant font-bold mt-1">
                {myTraining.some(t => t.status === 'Expired') ? 'Action Required: Expired Certs' : 'All Certifications Valid'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Alerts & Quick Access */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Pager & Active Alerts */}
        <div className="lg:col-span-1 space-y-8">
          {/* Pager System */}
          <div className="card p-6 rounded-xl border-t-4 border-primary bg-surface-high/20">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
                <Radio className="w-5 h-5 text-primary animate-pulse" />
              </div>
              <div>
                <h3 className="text-sm font-black uppercase tracking-widest">Station Pager</h3>
                <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-tighter">Broadcast to On-Duty Crew</p>
              </div>
            </div>

            <form onSubmit={handleSendPager} className="space-y-4">
              <textarea
                value={pagerMessage}
                onChange={(e) => setPagerMessage(e.target.value)}
                placeholder="Enter broadcast message..."
                className="w-full bg-background border border-surface-high rounded-lg p-3 text-xs focus:border-primary outline-none min-h-[80px] resize-none"
                required
              />
              
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setPagerUrgent(!pagerUrgent)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-[10px] font-black uppercase tracking-widest transition-all ${
                    pagerUrgent 
                      ? 'bg-primary text-white shadow-lg shadow-primary/20' 
                      : 'bg-surface-high text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {pagerUrgent ? <AlertIcon className="w-3 h-3" /> : <Info className="w-3 h-3" />}
                  {pagerUrgent ? 'Urgent' : 'Information'}
                </button>

                <button
                  type="submit"
                  disabled={isSendingPager || !pagerMessage.trim()}
                  className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-primary/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-primary/20"
                >
                  <Send className={`w-3 h-3 ${isSendingPager ? 'animate-ping' : ''}`} />
                  {isSendingPager ? 'Sending...' : 'Broadcast'}
                </button>
              </div>

              {pagerStatus && (
                <div className={`p-2 rounded text-[9px] font-black uppercase tracking-widest text-center animate-in fade-in slide-in-from-top-1 ${
                  pagerStatus.type === 'success' ? 'bg-green-500/10 text-green-500' : 'bg-primary/10 text-primary'
                }`}>
                  {pagerStatus.text}
                </div>
              )}
            </form>
          </div>

          {/* Active Alerts List */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black text-on-surface-variant uppercase tracking-[0.2em]">Active Alerts</h3>
              <button 
                onClick={() => onNavigate('alerts')}
                className="text-[10px] font-black text-primary uppercase tracking-widest hover:underline"
              >
                View All
              </button>
            </div>
            <div className="space-y-3">
              {activeAlerts.length > 0 ? (
                activeAlerts.slice(0, 3).map((alert) => (
                  <div 
                    key={alert.id} 
                    className={`p-4 rounded-lg border-l-4 bg-surface-high/50 border-primary animate-in fade-in slide-in-from-left-4 duration-500`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-primary/10 text-primary rounded border border-primary/20">
                        {alert.severity}
                      </span>
                      <span className="text-[8px] text-on-surface-variant font-mono">{format(new Date(alert.timestamp), 'HH:mm')}</span>
                    </div>
                    <p className="text-xs font-black uppercase tracking-tight">{alert.title}</p>
                    <p className="text-[10px] text-on-surface-variant line-clamp-2 mt-1">{alert.message}</p>
                  </div>
                ))
              ) : (
                <div className="p-8 rounded-lg border border-dashed border-surface-high flex flex-col items-center justify-center text-center">
                  <ShieldAlert className="w-8 h-8 text-on-surface-variant opacity-20 mb-2" />
                  <p className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">No Active Alerts</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quick Access Menu */}
        <div className="lg:col-span-2 space-y-8">
          {/* Who's On Duty Snippet */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black text-on-surface-variant uppercase tracking-[0.2em]">Who's On Duty</h3>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase bg-primary/10 text-primary px-2 py-0.5 rounded border border-primary/20">
                  {shiftInfo.watch !== 'None' ? `Watch ${shiftInfo.watch}` : 'No Active Watch'}
                </span>
                {shiftInfo.dayStaff && (
                  <span className="text-[10px] font-black uppercase bg-blue-500/10 text-blue-500 px-2 py-0.5 rounded border border-blue-500/20">
                    Day Staff Active
                  </span>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {personnel
                .filter(member => {
                  if (member.isBookedOn) return true;
                  if (member.status === 'Dispatched' || member.status === 'Standby') return true;
                  if (member.watch === 'Day' && shiftInfo.dayStaff) return true;
                  return member.watch === shiftInfo.watch;
                })
                .slice(0, 6)
                .map(member => (
                  <div key={member.id} className="p-3 rounded-xl bg-surface-high/30 border border-white/5 flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-surface-high flex items-center justify-center border border-white/5">
                      <UserCheck className="w-4 h-4 text-green-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[8px] font-black uppercase text-on-surface-variant truncate">{member.rank}</p>
                      <p className="text-[10px] font-black uppercase truncate">{member.name}</p>
                    </div>
                  </div>
                ))}
            </div>
            <button 
              onClick={() => onNavigate('availability')}
              className="w-full py-2 border border-dashed border-surface-high rounded-xl text-[10px] font-black uppercase tracking-widest text-on-surface-variant hover:text-primary hover:border-primary/50 transition-all"
            >
              View Full Station Roster
            </button>
          </div>

          <h3 className="text-xs font-black text-on-surface-variant uppercase tracking-[0.2em]">Quick Access Modules</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {quickLinks.map((link) => (
              <button
                key={link.id}
                onClick={() => handleQuickLinkClick(link.id)}
                className="card p-4 rounded-lg flex items-center gap-4 group hover:border-primary/50 transition-all text-left"
              >
                <div className="w-12 h-12 bg-surface-high rounded flex items-center justify-center group-hover:bg-primary/10 transition-colors">
                  <link.icon className="w-6 h-6 text-on-surface-variant group-hover:text-primary transition-colors" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-black uppercase tracking-wider">{link.label}</p>
                  <p className="text-xs text-on-surface-variant">{link.description}</p>
                </div>
                <ChevronRight className="w-5 h-5 text-on-surface-variant group-hover:text-primary group-hover:translate-x-1 transition-all" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
