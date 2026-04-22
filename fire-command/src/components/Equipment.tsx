import { useState, useEffect, useMemo } from 'react';
import { collection, onSnapshot, addDoc, deleteDoc, doc, updateDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, auth } from '../firebase';
import { Trash2, Edit2, ShieldAlert, CheckCircle2, AlertTriangle, XCircle, Clock, Bell, AlertCircle, Calendar as CalendarIcon, List, History as HistoryIcon, ChevronLeft, ChevronRight, MessageSquare, RefreshCw, ShieldCheck } from 'lucide-react';
import DataManager from './DataManager';
import ManualEntryModal from './ManualEntryModal';
import FilterSortControls from './FilterSortControls';
import { utils, writeFile } from 'xlsx';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameDay, addMonths, subMonths, isPast, addDays, isSameMonth } from 'date-fns';

interface EquipmentItem {
  id: string;
  name: string;
  category: string;
  status: 'Operational' | 'Maintenance' | 'Out of Service';
  serialNumber?: string;
  nextMaintenanceDate?: string;
  maintenanceNotes?: string;
  recurrenceMonths?: number;
}

interface EquipmentHistory {
  id: string;
  equipmentId: string;
  equipmentName: string;
  oldStatus: string;
  newStatus: string;
  notes?: string;
  timestamp: string;
}

export default function Equipment() {
  const [items, setItems] = useState<EquipmentItem[]>([]);
  const [history, setHistory] = useState<EquipmentHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingItem, setEditingItem] = useState<EquipmentItem | null>(null);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);
  const [viewingHistory, setViewingHistory] = useState<EquipmentItem | null>(null);
  const [activeView, setActiveView] = useState<'list' | 'calendar'>('calendar');
  
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  
  // Calendar State
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [calendarFilter, setCalendarFilter] = useState('all');
  
  // Filter & Sort State
  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    if (!auth.currentUser) return;

    const unsubEquipment = onSnapshot(collection(db, 'equipment'), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as EquipmentItem));
      setItems(data);
      setLoading(false);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'equipment'));

    const unsubHistory = onSnapshot(collection(db, 'equipmentHistory'), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as EquipmentHistory));
      setHistory(data.sort((a, b) => b.timestamp.localeCompare(a.timestamp)));
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'equipmentHistory'));

    return () => {
      unsubEquipment();
      unsubHistory();
    };
  }, []);

  const filteredAndSortedItems = useMemo(() => {
    let result = [...items];

    // Filter
    if (filter !== 'all') {
      result = result.filter(item => item.status === filter);
    }

    // Sort
    result.sort((a, b) => {
      const valA = (a[sortBy as keyof EquipmentItem] || '').toString().toLowerCase();
      const valB = (b[sortBy as keyof EquipmentItem] || '').toString().toLowerCase();
      
      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });

    return result;
  }, [items, filter, sortBy, sortOrder]);

  const handleBulkUpload = async (data: any[]) => {
    const batch = writeBatch(db);
    data.forEach(item => {
      const docRef = doc(collection(db, 'equipment'));
      const cleanedItem = {
        name: item.name || 'Unnamed Asset',
        category: item.category || 'General',
        status: ['Operational', 'Maintenance', 'Out of Service'].includes(item.status) ? item.status : 'Operational',
        serialNumber: item.serialNumber || 'N/A',
        nextMaintenanceDate: item.nextMaintenanceDate || '',
        maintenanceNotes: item.maintenanceNotes || '',
        recurrenceMonths: item.recurrenceMonths ? parseInt(item.recurrenceMonths) : null
      };
      batch.set(docRef, cleanedItem);
    });
    await batch.commit();
  };

  const handleExport = () => {
    const exportData = items.map(({ id, ...rest }) => rest);
    const ws = utils.json_to_sheet(exportData);
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, "Equipment");
    writeFile(wb, "equipment_report.xlsx");
  };

  const handleManualAdd = async (item: any) => {
    const cleanedItem = { ...item };
    if (cleanedItem.recurrenceMonths) {
      cleanedItem.recurrenceMonths = parseInt(cleanedItem.recurrenceMonths);
    }
    await addDoc(collection(db, 'equipment'), cleanedItem);
  };

  const handleEdit = async (item: any) => {
    if (!editingItem) return;
    const { id, ...rest } = item;
    
    // Parse recurrence if it's a string
    if (rest.recurrenceMonths) {
      rest.recurrenceMonths = parseInt(rest.recurrenceMonths);
    }

    // Log history if status changed
    if (editingItem.status !== rest.status) {
      try {
        await addDoc(collection(db, 'equipmentHistory'), {
          equipmentId: editingItem.id,
          equipmentName: editingItem.name,
          oldStatus: editingItem.status,
          newStatus: rest.status,
          notes: rest.maintenanceNotes || 'Status update',
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, 'equipmentHistory');
      }
    }

    await updateDoc(doc(db, 'equipment', editingItem.id), rest);
    setEditingItem(null);
  };

  const handleCompleteMaintenance = async (item: EquipmentItem) => {
    if (!item.recurrenceMonths) {
      alert('Please set a recurrence period for this item first.');
      return;
    }

    let nextDate = new Date();
    const recurrence = item.recurrenceMonths.toString();

    if (recurrence === '1 Week') nextDate = addDays(nextDate, 7);
    else if (recurrence === '2 Weeks') nextDate = addDays(nextDate, 14);
    else if (recurrence.includes('Month')) {
      const months = parseInt(recurrence);
      nextDate = addMonths(nextDate, months);
    } else {
      // Fallback for old numeric values
      nextDate = addMonths(nextDate, parseInt(recurrence));
    }

    const formattedDate = format(nextDate, 'yyyy-MM-dd');

    try {
      await updateDoc(doc(db, 'equipment', item.id), {
        status: 'Operational',
        nextMaintenanceDate: formattedDate,
        maintenanceNotes: `Maintenance completed on ${format(new Date(), 'PPP')}.`
      });

      await addDoc(collection(db, 'equipmentHistory'), {
        equipmentId: item.id,
        equipmentName: item.name,
        oldStatus: item.status,
        newStatus: 'Operational',
        notes: `Scheduled maintenance completed. Next due: ${formattedDate}`,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'equipment');
    }
  };

  const handleQuickInspection = async (item: EquipmentItem) => {
    const nextDate = addDays(new Date(), 7);
    const formattedDate = format(nextDate, 'yyyy-MM-dd');

    try {
      await updateDoc(doc(db, 'equipment', item.id), {
        nextMaintenanceDate: formattedDate,
        maintenanceNotes: `Quick inspection performed on ${format(new Date(), 'PPP')}.`
      });

      await addDoc(collection(db, 'equipmentHistory'), {
        equipmentId: item.id,
        equipmentName: item.name,
        oldStatus: item.status,
        newStatus: item.status,
        notes: `Quick inspection performed. Next due: ${formattedDate}`,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'equipment');
    }
  };

  const handleDelete = async (id: string) => {
    await deleteDoc(doc(db, 'equipment', id));
    setItemToDelete(null);
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'Operational': return <CheckCircle2 className="w-4 h-4 text-green-500" />;
      case 'Maintenance': return <AlertTriangle className="w-4 h-4 text-yellow-500" />;
      case 'Out of Service': return <XCircle className="w-4 h-4 text-primary" />;
      default: return null;
    }
  };

  const fields = [
    { key: 'name', label: 'Asset Name (e.g. Dräger PSS 7000)', type: 'text' },
    { key: 'category', label: 'Category (e.g. BA, Rescue Pump)', type: 'text' },
    { key: 'status', label: 'Status', type: 'select', options: ['Operational', 'Maintenance', 'Out of Service'] },
    { key: 'serialNumber', label: 'Serial Number', type: 'text' },
    { key: 'nextMaintenanceDate', label: 'Next Maintenance Date', type: 'date' },
    { key: 'recurrenceMonths', label: 'Recurrence', type: 'select', options: ['1 Week', '2 Weeks', '1 Month', '3 Months', '6 Months', '12 Months', '24 Months'], optional: true },
    { key: 'maintenanceNotes', label: 'Maintenance Notes', type: 'textarea', optional: true },
  ];

  const filterOptions = [
    { label: 'Operational', value: 'Operational' },
    { label: 'Maintenance', value: 'Maintenance' },
    { label: 'Out of Service', value: 'Out of Service' },
  ];

  const sortOptions = [
    { label: 'Name', value: 'name' },
    { label: 'Category', value: 'category' },
    { label: 'Status', value: 'status' },
  ];

  const maintenanceNeeds = useMemo(() => {
    const now = new Date();
    const overdue = items.filter(item => {
      if (!item.nextMaintenanceDate) return false;
      const date = new Date(item.nextMaintenanceDate);
      return isPast(date) && !isSameDay(date, now);
    });
    const dueSoon = items.filter(item => {
      if (!item.nextMaintenanceDate) return false;
      const date = new Date(item.nextMaintenanceDate);
      const nextWeek = addDays(now, 7);
      return (isSameDay(date, now) || (date > now && date < nextWeek));
    });
    return { overdue, dueSoon };
  }, [items]);

  const syncAlerts = async () => {
    setSyncing(true);
    setSyncMessage(null);
    const batch = writeBatch(db);
    const { overdue, dueSoon } = maintenanceNeeds;
    
    [...overdue, ...dueSoon].forEach(item => {
      const isOverdue = overdue.includes(item);
      const alertRef = doc(collection(db, 'alerts'));
      batch.set(alertRef, {
        title: `Maintenance ${isOverdue ? 'Overdue' : 'Due Soon'}: ${item.name}`,
        message: `Asset ${item.name} (${item.serialNumber || 'No Serial'}) is ${isOverdue ? 'overdue' : 'due soon'} for maintenance. Scheduled date: ${item.nextMaintenanceDate}`,
        severity: isOverdue ? 'Critical' : 'High',
        timestamp: new Date().toISOString(),
        active: true
      });
    });

    try {
      await batch.commit();
      setSyncMessage({ 
        type: 'success', 
        text: `Successfully created ${overdue.length + dueSoon.length} maintenance alerts.` 
      });
      setTimeout(() => setSyncMessage(null), 5000);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'alerts');
      setSyncMessage({ type: 'error', text: 'Failed to sync alerts.' });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-3xl font-black text-on-surface uppercase tracking-tight">Kit & Equipment</h2>
          <div className="flex gap-2 mt-2">
            <button 
              onClick={() => setActiveView('list')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-[10px] font-black uppercase tracking-widest transition-all ${
                activeView === 'list' ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'bg-surface-high text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <List className="w-3 h-3" />
              List View
            </button>
            <button 
              onClick={() => setActiveView('calendar')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-[10px] font-black uppercase tracking-widest transition-all ${
                activeView === 'calendar' ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'bg-surface-high text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <CalendarIcon className="w-3 h-3" />
              Kit Calendar
            </button>
          </div>
        </div>
        <div className="flex gap-4">
          {syncMessage && (
            <div className={`flex items-center gap-2 px-4 py-2 rounded-md text-[10px] font-black uppercase tracking-widest animate-in fade-in slide-in-from-top-2 ${
              syncMessage.type === 'success' ? 'bg-green-500/10 text-green-500 border border-green-500/20' : 'bg-primary/10 text-primary border border-primary/20'
            }`}>
              {syncMessage.type === 'success' ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
              {syncMessage.text}
            </div>
          )}
          {(maintenanceNeeds.overdue.length > 0 || maintenanceNeeds.dueSoon.length > 0) && (
            <button 
              onClick={syncAlerts}
              disabled={syncing}
              className="flex items-center gap-2 px-4 py-2 bg-primary/10 border border-primary/20 rounded-md text-xs font-black uppercase tracking-widest text-primary hover:bg-primary/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Bell className={syncing ? 'w-4 h-4 animate-spin' : 'w-4 h-4'} />
              {syncing ? 'Syncing...' : 'Sync Alerts'}
            </button>
          )}
          <DataManager 
            title="Kit" 
            fields={fields} 
            onUpload={handleBulkUpload} 
            onManualAdd={handleManualAdd} 
            onExport={handleExport}
          />
        </div>
      </div>

      {activeView === 'list' ? (
        <>
          {/* Maintenance Summary Section */}
          {(maintenanceNeeds.overdue.length > 0 || maintenanceNeeds.dueSoon.length > 0) && (
            <div className="card p-4 rounded-xl bg-primary/5 border border-primary/20 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-primary" />
                <h3 className="text-sm font-black uppercase tracking-wider">Maintenance Attention Required</h3>
              </div>
              <div className="flex flex-wrap gap-4">
                {maintenanceNeeds.overdue.length > 0 && (
                  <div className="flex items-center gap-2 px-3 py-1.5 bg-primary text-white rounded-lg text-[10px] font-black uppercase tracking-widest">
                    <AlertTriangle className="w-3 h-3" />
                    {maintenanceNeeds.overdue.length} Overdue
                  </div>
                )}
                {maintenanceNeeds.dueSoon.length > 0 && (
                  <div className="flex items-center gap-2 px-3 py-1.5 bg-yellow-500 text-black rounded-lg text-[10px] font-black uppercase tracking-widest">
                    <Clock className="w-3 h-3" />
                    {maintenanceNeeds.dueSoon.length} Due within 7 days
                  </div>
                )}
              </div>
            </div>
          )}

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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {filteredAndSortedItems.map((item) => {
              const isOverdue = item.nextMaintenanceDate && isPast(new Date(item.nextMaintenanceDate)) && !isSameDay(new Date(item.nextMaintenanceDate), new Date());
              const isDueSoon = item.nextMaintenanceDate && !isOverdue && 
                new Date(item.nextMaintenanceDate) < addDays(new Date(), 7);

              return (
                <div 
                  key={item.id} 
                  className={`card p-5 rounded-xl border-l-4 group relative overflow-hidden transition-all ${
                    isOverdue ? 'border-primary bg-primary/5 ring-2 ring-primary shadow-2xl shadow-primary/20' :
                    isDueSoon ? 'border-yellow-500 bg-yellow-500/5' :
                    item.status === 'Operational' ? 'border-green-500' :
                    item.status === 'Maintenance' ? 'border-yellow-500 bg-yellow-500/5' :
                    'border-primary bg-primary/5'
                  }`}
                >
                  <div className="flex justify-between items-start mb-4">
                    <div className={`w-10 h-10 rounded flex items-center justify-center ${
                      isOverdue ? 'bg-primary/20' :
                      isDueSoon ? 'bg-yellow-500/20' :
                      item.status === 'Operational' ? 'bg-green-500/10' :
                      item.status === 'Maintenance' ? 'bg-yellow-500/10' :
                      'bg-primary/10'
                    }`}>
                      <ShieldAlert className={`w-5 h-5 ${
                        isOverdue ? 'text-primary animate-pulse' :
                        isDueSoon ? 'text-yellow-500' :
                        item.status === 'Operational' ? 'text-green-500' :
                        item.status === 'Maintenance' ? 'text-yellow-500' :
                        'text-primary'
                      }`} />
                    </div>
                    <div className="flex gap-1">
                      <button 
                        onClick={() => setViewingHistory(item)}
                        className="p-2 hover:bg-surface-high rounded-md transition-colors text-on-surface-variant hover:text-on-surface"
                        title="View History"
                      >
                        <HistoryIcon className="w-4 h-4" />
                      </button>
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
                    <p className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">{item.category}</p>
                    <h4 className="text-lg font-black uppercase tracking-tight">{item.name}</h4>
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-on-surface-variant font-mono">{item.serialNumber || 'NO SERIAL'}</p>
                      {item.nextMaintenanceDate && (
                        <div className={`flex items-center gap-1 text-[9px] font-black uppercase tracking-tighter ${
                          isOverdue ? 'text-primary' : isDueSoon ? 'text-yellow-500' : 'text-on-surface-variant'
                        }`}>
                          <Clock className="w-3 h-3" />
                          <span>Due: {item.nextMaintenanceDate}</span>
                        </div>
                      )}
                    </div>
                    {item.maintenanceNotes && (
                      <div className="mt-2 p-2 bg-surface-high/50 rounded text-[10px] text-on-surface-variant italic line-clamp-2">
                        <MessageSquare className="w-3 h-3 inline mr-1 opacity-50" />
                        {item.maintenanceNotes}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-4 border-t border-surface-high flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {getStatusIcon(item.status)}
                      <span className={`text-[10px] font-black uppercase tracking-widest ${
                        item.status === 'Operational' ? 'text-green-500' :
                        item.status === 'Maintenance' ? 'text-yellow-500' :
                        'text-primary'
                      }`}>{item.status}</span>
                    </div>
                    <div className="flex gap-2">
                      {item.status === 'Maintenance' && item.recurrenceMonths && (
                        <button 
                          onClick={() => handleCompleteMaintenance(item)}
                          className="flex items-center gap-1 px-2 py-1 bg-green-500 text-white rounded text-[8px] font-black uppercase tracking-widest hover:bg-green-600 transition-colors"
                        >
                          <RefreshCw className="w-2.5 h-2.5" />
                          Complete
                        </button>
                      )}
                      {item.status === 'Operational' && (
                        <button 
                          onClick={() => handleQuickInspection(item)}
                          className="flex items-center gap-1 px-2 py-1 bg-primary/10 text-primary border border-primary/20 rounded text-[8px] font-black uppercase tracking-widest hover:bg-primary/20 transition-colors"
                          title="Quick Inspection Check"
                        >
                          <ShieldCheck className="w-2.5 h-2.5" />
                          Inspect
                        </button>
                      )}
                      {isOverdue && (
                        <span className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-primary text-white rounded animate-pulse">
                          Maintenance Overdue
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="card p-6 rounded-xl space-y-6">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-4">
              <h3 className="text-xl font-black uppercase tracking-tight">{format(currentMonth, 'MMMM yyyy')}</h3>
              <div className="flex gap-1">
                <button onClick={() => setCurrentMonth(subMonths(currentMonth, 1))} className="p-2 hover:bg-surface-high rounded-full transition-colors">
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button onClick={() => setCurrentMonth(addMonths(currentMonth, 1))} className="p-2 hover:bg-surface-high rounded-full transition-colors">
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Filter Status:</span>
              <select 
                value={calendarFilter}
                onChange={(e) => setCalendarFilter(e.target.value)}
                className="bg-surface-high text-xs font-bold uppercase tracking-wider px-3 py-1.5 rounded-md border border-white/5 focus:outline-none focus:border-primary transition-colors"
              >
                <option value="all">All Statuses</option>
                {filterOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-px bg-surface-high border border-surface-high rounded-lg overflow-hidden">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
              <div key={day} className="bg-surface p-2 text-center text-[10px] font-black uppercase tracking-widest text-on-surface-variant">
                {day}
              </div>
            ))}
            {(() => {
              const monthStart = startOfMonth(currentMonth);
              const monthEnd = endOfMonth(monthStart);
              const startDate = startOfWeek(monthStart);
              const endDate = endOfWeek(monthEnd);
              const calendarDays = eachDayOfInterval({ start: startDate, end: endDate });

              return calendarDays.map((day, i) => {
                const dayItems = items.filter(item => 
                  item.nextMaintenanceDate && 
                  isSameDay(new Date(item.nextMaintenanceDate), day) &&
                  (calendarFilter === 'all' || item.status === calendarFilter)
                );
                const isCurrentMonth = isSameMonth(day, monthStart);

                return (
                  <div key={day.toString()} className={`bg-surface min-h-[120px] p-2 border-t border-surface-high ${i % 7 === 0 ? '' : 'border-l'} ${!isCurrentMonth ? 'opacity-30' : ''}`}>
                    <span className={`text-xs font-bold ${isSameDay(day, new Date()) ? 'text-primary' : 'text-on-surface-variant'}`}>
                      {format(day, 'd')}
                    </span>
                    <div className="mt-2 space-y-1">
                      {dayItems.map(item => (
                        <div 
                          key={item.id}
                          onClick={() => setEditingItem(item)}
                          className={`p-1.5 rounded text-[9px] font-bold uppercase tracking-tighter cursor-pointer transition-all hover:scale-105 ${
                            isPast(new Date(item.nextMaintenanceDate!)) && !isSameDay(new Date(item.nextMaintenanceDate!), new Date())
                              ? 'bg-primary text-white shadow-lg shadow-primary/20' 
                              : item.status === 'Operational' ? 'bg-green-500/10 text-green-600' : 'bg-yellow-500/10 text-yellow-600'
                          }`}
                        >
                          {item.name}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {/* History Modal */}
      {viewingHistory && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4 overflow-y-auto">
          <div className="card w-full max-w-2xl p-4 md:p-6 rounded-xl space-y-6 my-auto max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-primary/10 rounded flex items-center justify-center">
                  <HistoryIcon className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h3 className="text-xl font-black uppercase tracking-tight">Maintenance History</h3>
                  <p className="text-xs text-on-surface-variant">{viewingHistory.name} ({viewingHistory.serialNumber || 'No Serial'})</p>
                </div>
              </div>
              <button onClick={() => setViewingHistory(null)} className="p-2 hover:bg-surface-high rounded-full transition-colors">
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
              {history.filter(h => h.equipmentId === viewingHistory.id).length > 0 ? (
                <div className="relative pl-8 space-y-8 before:absolute before:left-3 before:top-2 before:bottom-2 before:w-0.5 before:bg-surface-high">
                  {history.filter(h => h.equipmentId === viewingHistory.id).map((h) => (
                    <div key={h.id} className="relative group">
                      {/* Timeline Dot */}
                      <div className={`absolute -left-[25px] top-1 w-4 h-4 rounded-full border-2 border-background z-10 ${
                        h.notes?.includes('Quick inspection') ? 'bg-primary' :
                        h.newStatus === 'Operational' ? 'bg-green-500' :
                        h.newStatus === 'Maintenance' ? 'bg-yellow-500' : 'bg-primary'
                      }`} />
                      
                      <div className="card p-4 rounded-xl border border-white/5 space-y-3 bg-surface-high/20 hover:bg-surface-high/40 transition-colors">
                        <div className="flex justify-between items-start">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-surface-high rounded text-on-surface-variant">{h.oldStatus}</span>
                              <ChevronRight className="w-3 h-3 text-on-surface-variant" />
                              <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded ${
                                h.newStatus === 'Operational' ? 'bg-green-500/20 text-green-500' : 'bg-yellow-500/20 text-yellow-500'
                              }`}>{h.newStatus}</span>
                            </div>
                            <p className="text-[10px] font-mono text-on-surface-variant">{format(new Date(h.timestamp), 'PPP p')}</p>
                          </div>
                          {h.notes?.includes('Quick inspection') && (
                            <span className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-primary/10 text-primary border border-primary/20 rounded">
                              Quick Check
                            </span>
                          )}
                        </div>
                        <div className="p-3 bg-background/50 rounded-lg border border-white/5">
                          <p className="text-xs text-on-surface leading-relaxed">
                            {h.notes || 'No detailed notes provided.'}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-12 text-on-surface-variant italic text-sm">
                  No history records found for this asset.
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button 
                onClick={() => setViewingHistory(null)}
                className="px-6 py-2 bg-surface-high rounded-lg text-xs font-black uppercase tracking-widest hover:bg-surface transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {filteredAndSortedItems.length === 0 && !loading && (
        <div className="card p-12 rounded-xl border-dashed border-2 border-surface-high flex flex-col items-center justify-center text-center space-y-4">
          <ShieldAlert className="w-12 h-12 text-on-surface-variant opacity-20" />
          <div>
            <p className="text-sm font-black uppercase tracking-wider">No Assets Found</p>
            <p className="text-xs text-on-surface-variant">Try adjusting your filters or add new equipment.</p>
          </div>
        </div>
      )}

      <ManualEntryModal 
        isOpen={!!editingItem}
        onClose={() => setEditingItem(null)}
        onSubmit={handleEdit}
        fields={fields}
        title="Kit"
        initialData={editingItem}
      />

      {/* Delete Confirmation Modal */}
      {itemToDelete && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-6 rounded-xl space-y-6 text-center">
            <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto">
              <AlertCircle className="w-8 h-8 text-primary" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-black uppercase tracking-tight">Confirm Deletion</h3>
              <p className="text-sm text-on-surface-variant">Are you sure you want to remove this asset? This action cannot be undone.</p>
            </div>
            <div className="flex gap-3">
              <button 
                onClick={() => setItemToDelete(null)}
                className="flex-1 px-4 py-3 bg-surface-high rounded-lg text-xs font-bold uppercase tracking-widest hover:bg-surface transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={() => handleDelete(itemToDelete)}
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
