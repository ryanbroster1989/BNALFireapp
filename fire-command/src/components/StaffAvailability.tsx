import { useState, useEffect } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, auth } from '../firebase';
import { 
  format, 
  addMonths, 
  subMonths, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  isSameMonth, 
  isSameDay, 
  addDays, 
  differenceInDays,
  startOfDay
} from 'date-fns';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Users, Clock, ShieldCheck } from 'lucide-react';

interface StaffItem {
  id: string;
  name: string;
  rank: string;
  watch: 'A' | 'B' | 'C' | 'D' | 'Day';
  status: 'On Duty' | 'Off Duty' | 'Standby' | 'Dispatched';
  assignment?: string;
  vehicle?: string;
}

// Reference date for watch rotation
// B shift starts days on April 11, 2026
const ROTATION_START = new Date(2026, 3, 11); 

const getWatchStatus = (date: Date, watch: 'A' | 'B' | 'C' | 'D' | 'Day') => {
  if (watch === 'Day') {
    const dayOfWeek = date.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      return 'Day Staff (08:00 - 16:30)';
    }
    return 'Off Duty';
  }

  const diff = differenceInDays(startOfDay(date), startOfDay(ROTATION_START));
  const cycleDay = ((diff % 8) + 8) % 8; // Ensure positive result

  const offsets = { 'B': 0, 'A': 2, 'C': 4, 'D': 6 };
  const watchDay = (cycleDay - offsets[watch as 'A'|'B'|'C'|'D'] + 8) % 8;

  if (watchDay === 0 || watchDay === 1) return 'Day Shift (06:00 - 18:00)';
  if (watchDay === 2 || watchDay === 3) return 'Night Shift (18:00 - 06:00)';
  return 'Off Duty';
};

export default function StaffAvailability() {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [staff, setStaff] = useState<StaffItem[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const handleDayClick = (date: Date) => {
    setSelectedDate(date);
    setIsModalOpen(true);
  };
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!auth.currentUser) return;

    const unsubscribe = onSnapshot(collection(db, 'personnel'), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as StaffItem));
      setStaff(data);
      setLoading(false);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'personnel'));

    return () => unsubscribe();
  }, []);

  const renderHeader = () => {
    return (
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center border border-primary/20">
            <CalendarIcon className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h2 className="text-3xl font-black text-on-surface uppercase tracking-tight">Staff Availability</h2>
            <p className="text-xs text-on-surface-variant font-bold uppercase tracking-widest">Watch Rotation</p>
          </div>
        </div>
        <div className="flex items-center gap-2 bg-surface-high p-1 rounded-xl border border-white/5">
          <button
            onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
            className="p-2 hover:bg-background rounded-lg transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="px-4 text-sm font-black uppercase tracking-widest min-w-[140px] text-center">
            {format(currentMonth, 'MMMM yyyy')}
          </span>
          <button
            onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
            className="p-2 hover:bg-background rounded-lg transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    );
  };

  const renderDays = () => {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return (
      <div className="grid grid-cols-7 mb-2">
        {days.map((day, index) => (
          <div key={index} className="text-center text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant py-2">
            {day}
          </div>
        ))}
      </div>
    );
  };

  const renderCells = () => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart);
    const endDate = endOfWeek(monthEnd);

    const rows = [];
    let days = [];
    let day = startDate;
    let formattedDate = "";

    while (day <= endDate) {
      for (let i = 0; i < 7; i++) {
        formattedDate = format(day, "d");
        const cloneDay = day;
        
        // Determine which watches are on duty
        const onDutyWatches = (['A', 'B', 'C', 'D', 'Day'] as const).filter(w => {
          const status = getWatchStatus(cloneDay, w);
          return status !== 'Off Duty';
        });

        days.push(
          <div
            key={day.toString()}
            className={`relative h-32 border border-surface-high p-2 transition-all cursor-pointer group ${
              !isSameMonth(day, monthStart) ? "bg-surface/30 opacity-30" : "bg-surface hover:bg-surface-high"
            } ${isSameDay(day, selectedDate) ? "ring-2 ring-primary z-10" : ""}`}
            onClick={() => handleDayClick(cloneDay)}
          >
            <span className={`text-xs font-black ${isSameDay(day, new Date()) ? "text-primary" : "text-on-surface-variant"}`}>
              {formattedDate}
            </span>
            
            <div className="mt-1 space-y-1 overflow-y-auto max-h-[80px] scrollbar-hide">
              {onDutyWatches.map(watch => (
                <div key={watch} className="flex flex-col">
                  <div className="flex items-center gap-1">
                    <div className={`w-1.5 h-1.5 rounded-full ${
                      watch === 'A' ? 'bg-red-500' :
                      watch === 'B' ? 'bg-blue-500' :
                      watch === 'C' ? 'bg-green-500' : 
                      watch === 'D' ? 'bg-yellow-500' : 'bg-purple-500'
                    }`} />
                    <span className="text-[8px] font-black uppercase tracking-tighter">
                      {watch === 'Day' ? 'Day Staff' : `Watch ${watch}`}
                    </span>
                  </div>
                  <div className="text-[7px] font-bold text-on-surface-variant uppercase tracking-tighter leading-none">
                    {getWatchStatus(cloneDay, watch).split(' (')[0]}
                  </div>
                </div>
              ))}
            </div>

            {isSameDay(day, selectedDate) && (
              <div className="absolute bottom-2 right-2">
                <ShieldCheck className="w-4 h-4 text-primary" />
              </div>
            )}
          </div>
        );
        day = addDays(day, 1);
      }
      rows.push(
        <div className="grid grid-cols-7" key={day.toString()}>
          {days}
        </div>
      );
      days = [];
    }
    return <div className="rounded-xl overflow-hidden border border-surface-high shadow-2xl">{rows}</div>;
  };

  const renderStaffList = () => {
    const onDutyWatches = (['A', 'B', 'C', 'D', 'Day'] as const).filter(w => {
      const status = getWatchStatus(selectedDate, w);
      return status !== 'Off Duty';
    });

    const isToday = isSameDay(selectedDate, new Date());
    const onDutyStaff = staff.filter(s => {
      const isShiftOn = onDutyWatches.includes(s.watch);
      const isBookedExtra = isToday && (s as any).isBookedOn;
      return isShiftOn || isBookedExtra;
    });
    const offDutyStaff = staff.filter(s => {
      const isShiftOn = onDutyWatches.includes(s.watch);
      const isBookedExtra = isToday && (s as any).isBookedOn;
      return !isShiftOn && !isBookedExtra;
    });

    return (
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* On Duty Section */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-black uppercase tracking-tight flex items-center gap-2">
              <Clock className="w-5 h-5 text-green-500" />
              On Duty <span className="text-on-surface-variant text-sm font-bold ml-2">
                {onDutyWatches.map(w => w === 'Day' ? 'Day Staff' : `Watch ${w}`).join(' & ')}
              </span>
            </h3>
            <span className="text-[10px] font-black uppercase tracking-widest px-2 py-1 bg-green-500/10 text-green-500 rounded">
              {onDutyStaff.length} Personnel
            </span>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {onDutyStaff.map(member => (
              <div key={member.id} className="card p-3 rounded-lg border-l-2 border-green-500 flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-surface-high flex items-center justify-center">
                  <Users className="w-4 h-4 text-on-surface-variant" />
                </div>
                <div className="flex-1">
                  <div className="flex justify-between items-start">
                    <p className="text-[8px] font-black uppercase tracking-widest text-on-surface-variant leading-none mb-1">{member.rank}</p>
                    <span className="text-[7px] font-black uppercase px-1 bg-surface-high rounded">{member.watch === 'Day' ? 'Day' : `Watch ${member.watch}`}</span>
                  </div>
                  <p className="text-sm font-black uppercase tracking-tight">{member.name}</p>
                  <p className="text-[7px] font-bold text-primary uppercase mt-1">{getWatchStatus(selectedDate, member.watch)}</p>
                </div>
              </div>
            ))}
            {onDutyStaff.length === 0 && (
              <p className="text-xs text-on-surface-variant italic p-4 bg-surface-high rounded-lg border border-dashed border-white/5">
                No staff assigned to these shifts.
              </p>
            )}
          </div>
        </div>

        {/* Off Duty Section */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-black uppercase tracking-tight flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-on-surface-variant" />
              Off Duty
            </h3>
            <span className="text-[10px] font-black uppercase tracking-widest px-2 py-1 bg-surface-high text-on-surface-variant rounded">
              {offDutyStaff.length} Personnel
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {offDutyStaff.map(member => (
              <div key={member.id} className="card p-3 rounded-lg border-l-2 border-surface-high flex items-center gap-3 opacity-60">
                <div className="w-8 h-8 rounded-full bg-surface-high flex items-center justify-center">
                  <Users className="w-4 h-4 text-on-surface-variant" />
                </div>
                <div>
                  <p className="text-[8px] font-black uppercase tracking-widest text-on-surface-variant leading-none mb-1">{member.rank}</p>
                  <p className="text-sm font-black uppercase tracking-tight">{member.name}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {renderHeader()}
      <div className="bg-surface rounded-2xl p-6 border border-surface-high shadow-xl">
        {renderDays()}
        {renderCells()}
      </div>
      {renderStaffList()}

      {/* On Duty Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4 overflow-y-auto">
          <div className="card w-full max-w-2xl p-4 md:p-6 rounded-2xl space-y-6 my-auto max-h-[90vh] overflow-y-auto flex flex-col">
            <div className="flex justify-between items-center flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center border border-primary/20">
                  <Users className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h3 className="text-xl font-black uppercase tracking-tight">Personnel on Duty</h3>
                  <p className="text-xs text-on-surface-variant font-bold uppercase tracking-widest">
                    {format(selectedDate, 'EEEE, do MMMM yyyy')}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setIsModalOpen(false)}
                className="p-2 hover:bg-surface-high rounded-full transition-colors"
              >
                <ChevronRight className="w-6 h-6 rotate-90" />
              </button>
            </div>

            <div className="space-y-6 flex-1 pr-1 custom-scrollbar overflow-y-auto">
              {/* On Duty Section */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-surface-high pb-2">
                  <h4 className="text-sm font-black uppercase tracking-widest flex items-center gap-2">
                    <Clock className="w-4 h-4 text-green-500" />
                    Active Shifts
                  </h4>
                  <div className="flex gap-2">
                    {(['A', 'B', 'C', 'D', 'Day'] as const).filter(w => getWatchStatus(selectedDate, w) !== 'Off Duty').map(w => (
                      <span key={w} className="text-[9px] font-black uppercase px-2 py-0.5 bg-primary/10 text-primary rounded border border-primary/20">
                        {w === 'Day' ? 'Day Staff' : `Watch ${w}`}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {staff.filter(s => getWatchStatus(selectedDate, s.watch) !== 'Off Duty').map(member => (
                    <div key={member.id} className="card p-4 rounded-xl border-l-4 border-green-500 flex items-center gap-4 bg-surface-high/30">
                      <div className="w-10 h-10 rounded-full bg-surface-high flex items-center justify-center border border-white/5">
                        <Users className="w-5 h-5 text-on-surface-variant" />
                      </div>
                      <div className="flex-1">
                        <div className="flex justify-between items-start">
                          <p className="text-[9px] font-black uppercase tracking-widest text-on-surface-variant leading-none mb-1">{member.rank}</p>
                          <span className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-surface-high rounded border border-white/5">
                            {member.watch === 'Day' ? 'Day' : `Watch ${member.watch}`}
                          </span>
                        </div>
                        <p className="text-base font-black uppercase tracking-tight">{member.name}</p>
                        <p className="text-[9px] font-bold text-primary uppercase mt-1 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {getWatchStatus(selectedDate, member.watch)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Off Duty Section */}
              <div className="space-y-4 pt-4 border-t border-surface-high">
                <h4 className="text-sm font-black uppercase tracking-widest flex items-center gap-2 text-on-surface-variant">
                  <ShieldCheck className="w-4 h-4" />
                  Off Duty Personnel
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {staff.filter(s => getWatchStatus(selectedDate, s.watch) === 'Off Duty').map(member => (
                    <div key={member.id} className="p-2 rounded-lg bg-surface-high/20 border border-white/5 opacity-50">
                      <p className="text-[7px] font-black uppercase tracking-tighter text-on-surface-variant truncate">{member.rank}</p>
                      <p className="text-[10px] font-black uppercase tracking-tight truncate">{member.name}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-surface-high">
              <button 
                onClick={() => setIsModalOpen(false)}
                className="px-8 py-3 bg-primary text-white rounded-xl text-xs font-black uppercase tracking-widest hover:bg-primary/90 transition-all shadow-lg shadow-primary/20"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
