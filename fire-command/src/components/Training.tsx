import { useState, useEffect, useMemo } from 'react';
import { collection, onSnapshot, addDoc, deleteDoc, doc, writeBatch, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, auth } from '../firebase';
import { Trash2, Edit2, GraduationCap, Calendar, CheckCircle2, AlertCircle, AlertTriangle, Users, MapPin, Clock, ChevronLeft, ChevronRight, Plus, UserPlus, UserMinus } from 'lucide-react';
import { format, addMonths, subMonths, startOfMonth, endOfMonth, startOfWeek, endOfWeek, isSameMonth, isSameDay, addDays, eachDayOfInterval, isPast, differenceInDays } from 'date-fns';
import DataManager from './DataManager';
import ManualEntryModal from './ManualEntryModal';
import FilterSortControls from './FilterSortControls';
import { utils, writeFile } from 'xlsx';

interface TrainingItem {
  id: string;
  staffName: string;
  courseName: string;
  completionDate: string;
  expiryDate: string;
  status: 'Valid' | 'Expiring Soon' | 'Expired';
}

interface Course {
  id: string;
  name: string;
  description: string;
  duration: string;
  category: string;
  enrolledStaff: string[]; // Personnel IDs
}

interface TrainingSession {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  location: string;
  attendees: string[];
  maxAttendees: number;
}

export default function Training({ isAdmin }: { isAdmin: boolean }) {
  const [activeTab, setActiveTab] = useState<'records' | 'calendar' | 'courses'>('calendar');
  const [items, setItems] = useState<TrainingItem[]>([]);
  const [sessions, setSessions] = useState<TrainingSession[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [personnel, setPersonnel] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingItem, setEditingItem] = useState<TrainingItem | null>(null);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);
  const [courseToDelete, setCourseToDelete] = useState<string | null>(null);
  const [isAddingSession, setIsAddingSession] = useState(false);
  const [isAddingCourse, setIsAddingCourse] = useState(false);
  const [selectedSession, setSelectedSession] = useState<TrainingSession | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);

  // Calendar State
  const [currentMonth, setCurrentMonth] = useState(new Date());

  // Filter & Sort State
  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('courseName');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    if (!auth.currentUser) return;

    const unsubRecords = onSnapshot(collection(db, 'training'), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as TrainingItem));
      setItems(data);
      setLoading(false);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'training'));

    const unsubSessions = onSnapshot(collection(db, 'trainingSessions'), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as TrainingSession));
      setSessions(data);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'trainingSessions'));

    const unsubCourses = onSnapshot(collection(db, 'courses'), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Course));
      setCourses(data);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'courses'));

    const unsubPersonnel = onSnapshot(collection(db, 'personnel'), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setPersonnel(data);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'personnel'));

    return () => {
      unsubRecords();
      unsubSessions();
      unsubCourses();
      unsubPersonnel();
    };
  }, []);

  useEffect(() => {
    if (selectedSession) {
      const updated = sessions.find(s => s.id === selectedSession.id);
      if (updated) {
        setSelectedSession(updated);
      }
    }
  }, [sessions]);

  const filteredAndSortedItems = useMemo(() => {
    let result = [...items];

    // Filter
    if (filter !== 'all') {
      if (filter === 'my-training') {
        result = result.filter(item => item.staffName === auth.currentUser?.displayName);
      } else {
        result = result.filter(item => calculateStatus(item.expiryDate) === filter);
      }
    }

    // Sort
    result.sort((a, b) => {
      const valA = (a[sortBy as keyof TrainingItem] || '').toString().toLowerCase();
      const valB = (b[sortBy as keyof TrainingItem] || '').toString().toLowerCase();
      
      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });

    return result;
  }, [items, filter, sortBy, sortOrder]);

  const calculateStatus = (expiryDate: string): 'Valid' | 'Expiring Soon' | 'Expired' => {
    if (!expiryDate) return 'Valid';
    const expiry = new Date(expiryDate);
    const now = new Date();
    const diff = differenceInDays(expiry, now);
    
    if (diff < 0) return 'Expired';
    if (diff <= 30) return 'Expiring Soon';
    return 'Valid';
  };

  const handleBulkUpload = async (data: any[]) => {
    const batch = writeBatch(db);
    data.forEach(item => {
      const docRef = doc(collection(db, 'training'));
      const expiryDate = item.expiryDate || '';
      const status = calculateStatus(expiryDate);
      
      const cleanedItem = {
        staffName: item.staffName || 'Unknown Staff',
        courseName: item.courseName || 'General Training',
        completionDate: item.completionDate || '',
        expiryDate: expiryDate,
        status: status
      };
      batch.set(docRef, cleanedItem);
    });
    await batch.commit();
  };

  const handleExport = () => {
    const exportData = items.map(({ id, ...rest }) => ({
      ...rest,
      status: calculateStatus(rest.expiryDate) // Ensure export has fresh status
    }));
    const ws = utils.json_to_sheet(exportData);
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, "Training");
    writeFile(wb, "training_report.xlsx");
  };

  const handleManualAdd = async (item: any) => {
    const status = calculateStatus(item.expiryDate);
    await addDoc(collection(db, 'training'), { ...item, status });
  };

  const handleEdit = async (item: any) => {
    if (!editingItem) return;
    const { id, ...rest } = item;
    const status = calculateStatus(rest.expiryDate);
    await updateDoc(doc(db, 'training', editingItem.id), { ...rest, status });
    setEditingItem(null);
  };

  const handleDelete = async (id: string) => {
    await deleteDoc(doc(db, 'training', id));
    setItemToDelete(null);
  };

  const fields = [
    { key: 'staffName', label: 'Staff Name', type: 'text' },
    { key: 'courseName', label: 'Course Name', type: 'text' },
    { key: 'completionDate', label: 'Completion Date', type: 'date' },
    { key: 'expiryDate', label: 'Expiry Date', type: 'date' },
    { key: 'status', label: 'Manual Status (Optional)', type: 'select', options: ['Valid', 'Expiring Soon', 'Expired'], optional: true },
  ];

  const filterOptions = [
    { label: 'Valid', value: 'Valid' },
    { label: 'Expiring Soon', value: 'Expiring Soon' },
    { label: 'Expired', value: 'Expired' },
    { label: 'My Training', value: 'my-training' },
  ];

  const sortOptions = [
    { label: 'Course Name', value: 'courseName' },
    { label: 'Staff Name', value: 'staffName' },
    { label: 'Completion Date', value: 'completionDate' },
    { label: 'Expiry Date', value: 'expiryDate' },
    { label: 'Status', value: 'status' },
  ];

  const handleAddSession = async (data: any) => {
    await addDoc(collection(db, 'trainingSessions'), {
      ...data,
      attendees: [],
      maxAttendees: parseInt(data.maxAttendees) || 20
    });
    setIsAddingSession(false);
  };

  const handleBookSession = async (sessionId: string) => {
    if (!auth.currentUser) return;
    const session = sessions.find(s => s.id === sessionId);
    if (!session) return;

    const isBooked = session.attendees.includes(auth.currentUser.uid);
    const newAttendees = isBooked 
      ? session.attendees.filter(id => id !== auth.currentUser?.uid)
      : [...session.attendees, auth.currentUser.uid];

    if (!isBooked && session.attendees.length >= session.maxAttendees) {
      alert('This session is full.');
      return;
    }

    await updateDoc(doc(db, 'trainingSessions', sessionId), {
      attendees: newAttendees
    });
  };

  const handleAddCourse = async (data: any) => {
    await addDoc(collection(db, 'courses'), {
      ...data,
      enrolledStaff: []
    });
    setIsAddingCourse(false);
  };

  const handleEditCourse = async (data: any) => {
    if (!editingCourse) return;
    const { id, ...rest } = data;
    await updateDoc(doc(db, 'courses', editingCourse.id), rest);
    setEditingCourse(null);
  };

  const handleDeleteCourse = async (id: string) => {
    await deleteDoc(doc(db, 'courses', id));
    setCourseToDelete(null);
  };

  const handleToggleEnrollment = async (courseId: string, personnelId: string) => {
    const course = courses.find(c => c.id === courseId);
    if (!course) return;

    const isEnrolled = course.enrolledStaff?.includes(personnelId);
    const newEnrolled = isEnrolled 
      ? course.enrolledStaff.filter(id => id !== personnelId)
      : [...(course.enrolledStaff || []), personnelId];

    await updateDoc(doc(db, 'courses', courseId), {
      enrolledStaff: newEnrolled
    });
  };

  const courseFields = [
    { key: 'name', label: 'Course Name', type: 'text' },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'duration', label: 'Duration', type: 'text' },
    { key: 'category', label: 'Category', type: 'text' },
  ];
  const sessionFields = [
    { key: 'title', label: 'Session Title', type: 'text' },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'time', label: 'Time', type: 'time' },
    { key: 'location', label: 'Location', type: 'text' },
    { key: 'maxAttendees', label: 'Max Attendees', type: 'number' },
  ];

  const renderCalendar = () => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart);
    const endDate = endOfWeek(monthEnd);
    const calendarDays = eachDayOfInterval({ start: startDate, end: endDate });

    return (
      <div className="space-y-6 animate-in fade-in duration-500">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between bg-surface p-4 rounded-xl border border-surface-high shadow-lg gap-4">
          <div className="flex items-center gap-4">
            <h3 className="text-xl font-black uppercase tracking-tight">{format(currentMonth, 'MMMM yyyy')}</h3>
            <div className="flex gap-1">
              <button onClick={() => setCurrentMonth(subMonths(currentMonth, 1))} className="p-2 hover:bg-surface-high rounded-lg transition-colors"><ChevronLeft className="w-5 h-5" /></button>
              <button onClick={() => setCurrentMonth(addMonths(currentMonth, 1))} className="p-2 hover:bg-surface-high rounded-lg transition-colors"><ChevronRight className="w-5 h-5" /></button>
            </div>
          </div>
          <button 
            onClick={() => setIsAddingSession(true)}
            className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-xs font-black uppercase tracking-widest hover:bg-primary/90 transition-all shadow-lg shadow-primary/20"
          >
            <Plus className="w-4 h-4" />
            Schedule Session
          </button>
        </div>

        <div className="grid grid-cols-7 gap-px bg-surface-high border border-surface-high rounded-xl overflow-hidden shadow-2xl">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
            <div key={day} className="bg-surface p-3 text-center text-[10px] font-black uppercase tracking-widest text-on-surface-variant">
              {day}
            </div>
          ))}
          {calendarDays.map((day, idx) => {
            const daySessions = sessions.filter(s => isSameDay(new Date(s.date), day));
            const isCurrentMonth = isSameMonth(day, monthStart);
            const isToday = isSameDay(day, new Date());

            return (
              <div 
                key={idx} 
                className={`min-h-[120px] bg-surface p-2 transition-colors hover:bg-surface-high/20 ${
                  !isCurrentMonth ? 'opacity-30' : ''
                }`}
              >
                <div className="flex justify-between items-start mb-2">
                  <span className={`text-xs font-black ${isToday ? 'w-6 h-6 bg-primary text-white rounded-full flex items-center justify-center' : 'text-on-surface-variant'}`}>
                    {format(day, 'd')}
                  </span>
                </div>
                <div className="space-y-1">
                  {daySessions.map(session => (
                    <div 
                      key={session.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSession(session);
                      }}
                      className={`p-1.5 rounded text-[9px] font-bold border cursor-pointer transition-all hover:scale-[1.02] ${
                        session.attendees.includes(auth.currentUser?.uid || '')
                          ? 'bg-green-500/10 border-green-500/20 text-green-500'
                          : 'bg-primary/10 border-primary/20 text-primary'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="truncate">{session.title}</span>
                        <span>{session.time}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Upcoming Sessions List */}
        <div className="space-y-4">
          <h3 className="text-xs font-black text-on-surface-variant uppercase tracking-[0.2em]">Upcoming Sessions</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sessions
              .filter(s => !isPast(new Date(s.date)) || isSameDay(new Date(s.date), new Date()))
              .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
              .map(session => {
                const isBooked = session.attendees.includes(auth.currentUser?.uid || '');
                const isFull = session.attendees.length >= session.maxAttendees;

                return (
                    <div key={session.id} onClick={() => setSelectedSession(session)} className="card p-5 rounded-xl border-l-4 border-primary flex flex-col justify-between cursor-pointer hover:bg-surface-high/10 transition-colors">
                      <div className="space-y-4">
                      <div className="flex justify-between items-start">
                        <div>
                          <h4 className="text-lg font-black uppercase tracking-tight">{session.title}</h4>
                          <p className="text-xs text-on-surface-variant mt-1">{session.description}</p>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-surface-high rounded text-on-surface-variant">
                            {format(new Date(session.date), 'PPP')}
                          </span>
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-primary/10 text-primary rounded border border-primary/20">
                            {session.time}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div className="flex items-center gap-2 text-[10px] font-bold uppercase text-on-surface-variant">
                          <MapPin className="w-3 h-3" />
                          {session.location}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] font-bold uppercase text-on-surface-variant">
                          <Users className="w-3 h-3" />
                          {session.attendees.length} / {session.maxAttendees} Enrolled
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-surface-high flex justify-between items-center">
                      <div className="flex -space-x-2">
                        {[...Array(Math.min(session.attendees.length, 5))].map((_, i) => (
                          <div key={i} className="w-6 h-6 rounded-full bg-surface-high border-2 border-background flex items-center justify-center">
                            <Users className="w-3 h-3 text-on-surface-variant" />
                          </div>
                        ))}
                        {session.attendees.length > 5 && (
                          <div className="w-6 h-6 rounded-full bg-primary/10 border-2 border-background flex items-center justify-center text-[8px] font-black text-primary">
                            +{session.attendees.length - 5}
                          </div>
                        )}
                      </div>

                      <button
                        onClick={() => handleBookSession(session.id)}
                        disabled={!isBooked && isFull}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${
                          isBooked
                            ? 'bg-green-500 text-white shadow-lg shadow-green-500/20'
                            : isFull
                              ? 'bg-surface-high text-on-surface-variant cursor-not-allowed'
                              : 'bg-primary text-white shadow-lg shadow-primary/20 hover:bg-primary/90'
                        }`}
                      >
                        {isBooked ? (
                          <><UserMinus className="w-3 h-3" /> Unbook</>
                        ) : (
                          <><UserPlus className="w-3 h-3" /> {isFull ? 'Full' : 'Book Session'}</>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <h2 className="text-3xl font-black text-on-surface uppercase tracking-tight">Training & Compliance</h2>
        
        <div className="flex items-center gap-2 p-1 bg-surface-high/50 rounded-xl border border-surface-high">
          <button 
            onClick={() => setActiveTab('records')}
            className={`px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${
              activeTab === 'records' ? 'bg-primary text-white shadow-lg' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Compliance Records
          </button>
          <button 
            onClick={() => setActiveTab('calendar')}
            className={`px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${
              activeTab === 'calendar' ? 'bg-primary text-white shadow-lg' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Training Calendar
          </button>
          {isAdmin && (
            <button 
              onClick={() => setActiveTab('courses')}
              className={`px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${
                activeTab === 'courses' ? 'bg-primary text-white shadow-lg' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Course Catalog
            </button>
          )}
        </div>

        {activeTab === 'records' && (
          <DataManager 
            title="Training" 
            fields={fields} 
            onUpload={handleBulkUpload} 
            onManualAdd={handleManualAdd} 
            onExport={handleExport}
          />
        )}
      </div>

      {activeTab === 'records' ? (
        <>
          <FilterSortControls 
            currentFilter={filter}
            currentSort={sortBy}
            currentOrder={sortOrder}
            filterOptions={filterOptions}
            sortOptions={sortOptions}
            onFilterChange={setFilter}
            onSortChange={setSortBy}
            onOrderChange={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAndSortedItems.map((item) => (
              <div key={item.id} className="card p-5 rounded-xl border-l-4 border-primary group">
                <div className="flex justify-between items-start mb-4">
                  <div className="w-10 h-10 bg-surface-high rounded flex items-center justify-center">
                    <GraduationCap className="w-5 h-5 text-on-surface-variant" />
                  </div>
                  <div className="flex gap-1">
                    <button 
                      onClick={() => setEditingItem(item)}
                      className="p-2 hover:bg-surface-high rounded-md transition-colors text-on-surface-variant hover:text-on-surface"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => setItemToDelete(item.id)}
                      className="p-2 hover:bg-primary/10 rounded-md transition-colors text-on-surface-variant hover:text-primary"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                
                <div className="space-y-1">
                  <p className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">{item.staffName}</p>
                  <h4 className="text-lg font-black uppercase tracking-tight">{item.courseName}</h4>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2">
                    <div className="flex items-center gap-1 text-[10px] text-on-surface-variant uppercase font-bold">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Done: {item.completionDate}</span>
                    </div>
                    <div className="flex items-center gap-1 text-[10px] text-on-surface-variant uppercase font-bold">
                      <Calendar className="w-3 h-3" />
                      <span>Exp: {item.expiryDate}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-surface-high flex items-center gap-2">
                  {calculateStatus(item.expiryDate) === 'Valid' ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <AlertCircle className="w-4 h-4 text-primary" />}
                  <span className={`text-[10px] font-black uppercase tracking-widest ${
                    calculateStatus(item.expiryDate) === 'Valid' ? 'text-green-500' : 'text-primary'
                  }`}>{calculateStatus(item.expiryDate)}</span>
                </div>
              </div>
            ))}
          </div>

          {filteredAndSortedItems.length === 0 && !loading && (
            <div className="card p-12 rounded-xl border-dashed border-2 border-surface-high flex flex-col items-center justify-center text-center space-y-4">
              <GraduationCap className="w-12 h-12 text-on-surface-variant opacity-20" />
              <div>
                <p className="text-sm font-black uppercase tracking-wider">No Records Found</p>
                <p className="text-xs text-on-surface-variant">Try adjusting your filters or add records manually.</p>
              </div>
            </div>
          )}
        </>
      ) : activeTab === 'calendar' ? (
        renderCalendar()
      ) : (
        <div className="space-y-6 animate-in fade-in duration-500">
          <div className="flex justify-between items-center bg-surface p-4 rounded-xl border border-surface-high shadow-lg">
            <div>
              <h3 className="text-xl font-black uppercase tracking-tight">Master Course Catalog</h3>
              <p className="text-xs text-on-surface-variant font-bold uppercase tracking-widest">Manage available training modules</p>
            </div>
            <button 
              onClick={() => setIsAddingCourse(true)}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-xs font-black uppercase tracking-widest hover:bg-primary/90 transition-all shadow-lg shadow-primary/20"
            >
              <Plus className="w-4 h-4" />
              Add New Course
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {courses.map((course) => (
              <div key={course.id} className="card p-6 rounded-2xl border-t-2 border-primary group flex flex-col justify-between">
                <div>
                  <div className="flex justify-between items-start mb-4">
                    <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center">
                      <GraduationCap className="w-6 h-6 text-primary" />
                    </div>
                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button 
                        onClick={() => setEditingCourse(course)}
                        className="p-2 hover:bg-surface-high rounded-lg transition-colors text-on-surface-variant hover:text-on-surface"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={() => setCourseToDelete(course.id)}
                        className="p-2 hover:bg-primary/10 rounded-lg transition-colors text-on-surface-variant hover:text-primary"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-surface-high rounded text-on-surface-variant tracking-widest">
                        {course.category}
                      </span>
                      <span className="text-[10px] font-bold text-on-surface-variant italic">
                        {course.duration}
                      </span>
                    </div>
                    <h4 className="text-xl font-black uppercase tracking-tight">{course.name}</h4>
                    <p className="text-sm text-on-surface-variant line-clamp-3 leading-relaxed">
                      {course.description}
                    </p>
                  </div>
                </div>

                <div className="mt-6 pt-6 border-t border-surface-high">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-on-surface-variant" />
                      <span className="text-[10px] font-black uppercase tracking-widest">
                        {(course.enrolledStaff || []).length} Staff Associated
                      </span>
                    </div>
                    <button 
                      onClick={() => setSelectedCourse(course)}
                      className="text-[10px] font-black text-primary uppercase tracking-widest hover:underline"
                    >
                      Manage Staff
                    </button>
                  </div>
                  
                  <div className="flex -space-x-2">
                    {(course.enrolledStaff || []).slice(0, 5).map((staffId) => {
                      const staff = personnel.find(p => p.id === staffId);
                      return (
                        <div 
                          key={staffId} 
                          title={staff?.name || 'Unknown Staff'}
                          className="w-8 h-8 rounded-full bg-surface-high border-2 border-background flex items-center justify-center overflow-hidden"
                        >
                          <Users className="w-4 h-4 text-on-surface-variant" />
                        </div>
                      );
                    })}
                    {(course.enrolledStaff || []).length > 5 && (
                      <div className="w-8 h-8 rounded-full bg-primary/10 border-2 border-background flex items-center justify-center text-[10px] font-black text-primary">
                        +{(course.enrolledStaff || []).length - 5}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ManualEntryModal 
        isOpen={!!editingItem}
        onClose={() => setEditingItem(null)}
        onSubmit={handleEdit}
        fields={fields}
        title="Training"
        initialData={editingItem}
      />

      <ManualEntryModal 
        isOpen={isAddingSession}
        onClose={() => setIsAddingSession(false)}
        onSubmit={handleAddSession}
        fields={sessionFields}
        title="Training Session"
      />

      {/* Session Details Modal */}
      {selectedSession && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
          <div className="card w-full max-w-lg p-8 rounded-2xl space-y-6 border-t-4 border-primary relative">
            <button 
              onClick={() => setSelectedSession(null)}
              className="absolute top-4 right-4 p-2 hover:bg-surface-high rounded-full transition-colors"
            >
              <ChevronLeft className="w-5 h-5 rotate-180" />
            </button>

            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center">
                  <GraduationCap className="w-6 h-6 text-primary" />
                </div>
                <div>
                  <h3 className="text-2xl font-black uppercase tracking-tight text-on-surface">{selectedSession.title}</h3>
                  <p className="text-xs text-on-surface-variant font-bold uppercase tracking-widest">Training Session Details</p>
                </div>
              </div>

              <p className="text-sm text-on-surface-variant leading-relaxed bg-surface-high/30 p-4 rounded-xl border border-surface-high">
                {selectedSession.description}
              </p>

              <div className="grid grid-cols-2 gap-4">
                <div className="flex items-center gap-3 p-3 bg-surface-high/50 rounded-xl border border-surface-high">
                  <Calendar className="w-4 h-4 text-primary" />
                  <div>
                    <p className="text-[8px] font-black uppercase tracking-widest text-on-surface-variant">Date</p>
                    <p className="text-xs font-bold">{format(new Date(selectedSession.date), 'PPP')}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 bg-surface-high/50 rounded-xl border border-surface-high">
                  <Clock className="w-4 h-4 text-primary" />
                  <div>
                    <p className="text-[8px] font-black uppercase tracking-widest text-on-surface-variant">Time</p>
                    <p className="text-xs font-bold">{selectedSession.time}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 bg-surface-high/50 rounded-xl border border-surface-high">
                  <MapPin className="w-4 h-4 text-primary" />
                  <div>
                    <p className="text-[8px] font-black uppercase tracking-widest text-on-surface-variant">Location</p>
                    <p className="text-xs font-bold">{selectedSession.location}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 bg-surface-high/50 rounded-xl border border-surface-high">
                  <Users className="w-4 h-4 text-primary" />
                  <div>
                    <p className="text-[8px] font-black uppercase tracking-widest text-on-surface-variant">Capacity</p>
                    <p className="text-xs font-bold">{selectedSession.attendees.length} / {selectedSession.maxAttendees}</p>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant">Current Attendees</h4>
                <div className="flex flex-wrap gap-2">
                  {selectedSession.attendees.length > 0 ? (
                    selectedSession.attendees.map((uid, i) => (
                      <div key={i} className="flex items-center gap-2 px-3 py-1.5 bg-surface-high rounded-lg border border-surface-high text-[10px] font-bold">
                        <div className="w-4 h-4 rounded-full bg-primary/20 flex items-center justify-center">
                          <Users className="w-2 h-2 text-primary" />
                        </div>
                        <span>Staff ID: {uid.slice(0, 8)}...</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-[10px] text-on-surface-variant italic">No attendees yet.</p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-4 border-t border-surface-high">
              <button 
                onClick={() => setSelectedSession(null)}
                className="flex-1 px-6 py-4 bg-surface-high rounded-xl text-xs font-black uppercase tracking-widest hover:bg-surface transition-colors"
              >
                Close
              </button>
              <button 
                onClick={() => {
                  handleBookSession(selectedSession.id);
                  // Update local state for immediate feedback in modal
                  const isBooked = selectedSession.attendees.includes(auth.currentUser?.uid || '');
                  const newAttendees = isBooked 
                    ? selectedSession.attendees.filter(id => id !== auth.currentUser?.uid)
                    : [...selectedSession.attendees, auth.currentUser?.uid || ''];
                  setSelectedSession({...selectedSession, attendees: newAttendees});
                }}
                disabled={!selectedSession.attendees.includes(auth.currentUser?.uid || '') && selectedSession.attendees.length >= selectedSession.maxAttendees}
                className={`flex-1 flex items-center justify-center gap-2 px-6 py-4 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
                  selectedSession.attendees.includes(auth.currentUser?.uid || '')
                    ? 'bg-green-500 text-white shadow-lg shadow-green-500/20'
                    : selectedSession.attendees.length >= selectedSession.maxAttendees
                      ? 'bg-surface-high text-on-surface-variant cursor-not-allowed'
                      : 'bg-primary text-white shadow-lg shadow-primary/20 hover:bg-primary/90'
                }`}
              >
                {selectedSession.attendees.includes(auth.currentUser?.uid || '') ? (
                  <><UserMinus className="w-4 h-4" /> Cancel Attendance</>
                ) : (
                  <><UserPlus className="w-4 h-4" /> {selectedSession.attendees.length >= selectedSession.maxAttendees ? 'Session Full' : 'Mark Attendance'}</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <ManualEntryModal 
        isOpen={isAddingSession}
        onClose={() => setIsAddingSession(false)}
        onSubmit={handleAddSession}
        fields={sessionFields}
        title="Training Session"
      />

      <ManualEntryModal 
        isOpen={isAddingCourse}
        onClose={() => setIsAddingCourse(false)}
        onSubmit={handleAddCourse}
        fields={courseFields}
        title="New Course"
      />

      <ManualEntryModal 
        isOpen={!!editingCourse}
        onClose={() => setEditingCourse(null)}
        onSubmit={handleEditCourse}
        fields={courseFields}
        title="Edit Course"
        initialData={editingCourse}
      />

      {/* Course Enrollment Modal */}
      {selectedCourse && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
          <div className="card w-full max-w-xl p-8 rounded-2xl space-y-6 border-t-4 border-primary relative max-h-[80vh] flex flex-col">
            <button 
              onClick={() => setSelectedCourse(null)}
              className="absolute top-4 right-4 p-2 hover:bg-surface-high rounded-full transition-colors"
            >
              <ChevronLeft className="w-5 h-5 rotate-180" />
            </button>

            <div className="space-y-4 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center">
                  <Users className="w-6 h-6 text-primary" />
                </div>
                <div>
                  <h3 className="text-2xl font-black uppercase tracking-tight text-on-surface">Associate Staff</h3>
                  <p className="text-xs text-on-surface-variant font-bold uppercase tracking-widest">{selectedCourse.name}</p>
                </div>
              </div>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                Toggle staff members to associate them with this training course. These staff will be tracked for this specific module.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto pr-2 space-y-2 custom-scrollbar border-y border-surface-high py-4">
              {personnel
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((member) => (
                  <div 
                    key={member.id} 
                    className={`p-3 rounded-xl border flex items-center justify-between transition-all ${
                      selectedCourse.enrolledStaff?.includes(member.id)
                        ? 'bg-primary/10 border-primary/30'
                        : 'bg-surface-high/20 border-white/5 hover:border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-surface-high flex items-center justify-center border border-white/5 font-black text-[10px] text-on-surface-variant">
                        {member.name.charAt(0)}
                      </div>
                      <div>
                        <p className="text-[8px] font-black uppercase tracking-widest text-on-surface-variant leading-none mb-1">{member.rank}</p>
                        <p className="text-sm font-black uppercase tracking-tight">{member.name}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => handleToggleEnrollment(selectedCourse.id, member.id)}
                      className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
                        selectedCourse.enrolledStaff?.includes(member.id)
                          ? 'bg-green-500 text-white shadow-lg shadow-green-500/20'
                          : 'bg-surface-high text-on-surface-variant hover:bg-primary hover:text-white'
                      }`}
                    >
                      {selectedCourse.enrolledStaff?.includes(member.id) ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : (
                        <Plus className="w-5 h-5" />
                      )}
                    </button>
                  </div>
                ))}
            </div>

            <div className="pt-4 flex justify-end">
              <button 
                onClick={() => setSelectedCourse(null)}
                className="px-8 py-3 bg-primary text-white rounded-xl text-xs font-black uppercase tracking-widest hover:bg-primary/90 transition-all shadow-lg shadow-primary/20"
              >
                Finished
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Course Confirmation Modal */}
      {courseToDelete && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[120] flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-6 rounded-xl space-y-6 text-center">
            <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto">
              <AlertTriangle className="w-8 h-8 text-primary" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-black uppercase tracking-tight">Remove Course?</h3>
              <p className="text-sm text-on-surface-variant">Deleting this course will remove it from the catalog. Enrollment data will be lost.</p>
            </div>
            <div className="flex gap-3">
              <button 
                onClick={() => setCourseToDelete(null)}
                className="flex-1 px-4 py-3 bg-surface-high rounded-lg text-xs font-bold uppercase tracking-widest hover:bg-surface transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={() => handleDeleteCourse(courseToDelete)}
                className="flex-1 px-4 py-3 bg-primary text-white rounded-lg text-xs font-bold uppercase tracking-widest hover:bg-primary/90 transition-colors shadow-lg shadow-primary/20"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
