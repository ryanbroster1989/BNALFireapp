import { useState, useEffect, useMemo } from 'react';
import { collection, onSnapshot, addDoc, deleteDoc, doc, writeBatch, updateDoc, query, orderBy, limit } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, auth } from '../firebase';
import { Trash2, Edit2, Users, BadgeCheck, Clock, MapPin, Truck, ArrowLeftRight, Check, X, History as HistoryIcon, AlertCircle, Plus } from 'lucide-react';
import DataManager from './DataManager';
import ManualEntryModal from './ManualEntryModal';
import FilterSortControls from './FilterSortControls';
import { utils, writeFile } from 'xlsx';

interface StaffItem {
  id: string;
  name: string;
  rank: string;
  watch: 'A' | 'B' | 'C' | 'D' | 'Day';
  status: 'On Duty' | 'Off Duty' | 'Standby' | 'Dispatched';
  assignment?: string;
  vehicle?: string;
  uid?: string; // Linked user ID
  isBookedOn?: boolean;
}

interface UserRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  assignedPersonnelId: string | null;
}

interface SwapRequest {
  id: string;
  requesterId: string;
  requesterName: string;
  requesterWatch: 'A' | 'B' | 'C' | 'D' | 'Day';
  targetId: string;
  targetName: string;
  targetWatch: 'A' | 'B' | 'C' | 'D' | 'Day';
  status: 'Pending' | 'Approved' | 'Rejected';
  timestamp: string;
  reason?: string;
}

interface StaffHistory {
  id: string;
  staffId: string;
  staffName: string;
  type: 'Status Change' | 'Assignment Change' | 'Vehicle Change' | 'Watch Swap';
  oldValue?: string;
  newValue: string;
  timestamp: string;
}

export default function StaffRota({ isAdmin }: { isAdmin: boolean }) {
  const [items, setItems] = useState<StaffItem[]>([]);
  const [swapRequests, setSwapRequests] = useState<SwapRequest[]>([]);
  const [historyItems, setHistoryItems] = useState<StaffHistory[]>([]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingItem, setEditingItem] = useState<StaffItem | null>(null);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);
  const [proposingSwapFor, setProposingSwapFor] = useState<StaffItem | null>(null);
  const [editingSwapRequest, setEditingSwapRequest] = useState<SwapRequest | null>(null);
  const [linkingUser, setLinkingUser] = useState<UserRecord | null>(null);
  const [swapReason, setSwapReason] = useState('');
  const [targetStaffId, setTargetStaffId] = useState('');
  const [activeTab, setActiveTab] = useState<'rota' | 'history' | 'unassigned'>('rota');

  // Filter & Sort State
  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    if (!auth.currentUser) return;

    const unsubPersonnel = onSnapshot(collection(db, 'personnel'), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as StaffItem));
      setItems(data);
      setLoading(false);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'personnel'));

    const unsubSwaps = onSnapshot(
      query(collection(db, 'swapRequests'), orderBy('timestamp', 'desc')),
      (snapshot) => {
        const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as SwapRequest));
        setSwapRequests(data);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'swapRequests')
    );

    const unsubHistory = onSnapshot(
      query(collection(db, 'staffHistory'), orderBy('timestamp', 'desc'), limit(50)),
      (snapshot) => {
        const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as StaffHistory));
        setHistoryItems(data);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'staffHistory')
    );

    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snapshot) => {
        const data = snapshot.docs.map(doc => ({ ...doc.data() } as UserRecord));
        setUsers(data);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'users')
    );

    return () => {
      unsubPersonnel();
      unsubSwaps();
      unsubHistory();
      unsubUsers();
    };
  }, []);

  const unassignedUsers = useMemo(() => {
    return users.filter(u => !u.assignedPersonnelId);
  }, [users]);

  const handleLinkUser = async (personnelId: string) => {
    if (!linkingUser) return;
    
    try {
      const batch = writeBatch(db);
      
      // Update personnel record with UID
      batch.update(doc(db, 'personnel', personnelId), {
        uid: linkingUser.uid
      });
      
      // Update user record with personnel ID
      batch.update(doc(db, 'users', linkingUser.uid), {
        assignedPersonnelId: personnelId
      });
      
      await batch.commit();
      setLinkingUser(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'personnel/users');
    }
  };

  const filteredAndSortedItems = useMemo(() => {
    let result = [...items];

    // Filter
    if (filter !== 'all') {
      result = result.filter(item => item.status === filter);
    }

    // Sort
    result.sort((a, b) => {
      const valA = (a[sortBy as keyof StaffItem] || '').toString().toLowerCase();
      const valB = (b[sortBy as keyof StaffItem] || '').toString().toLowerCase();
      
      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });

    return result;
  }, [items, filter, sortBy, sortOrder]);

  const logHistory = async (staffId: string, staffName: string, type: StaffHistory['type'], oldValue: string | undefined, newValue: string) => {
    if (oldValue === newValue) return;
    try {
      await addDoc(collection(db, 'staffHistory'), {
        staffId,
        staffName,
        type,
        oldValue: oldValue || 'None',
        newValue,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'staffHistory');
    }
  };

  const handleBulkUpload = async (data: any[]) => {
    const batch = writeBatch(db);
    const existingNames = new Set(items.map(i => i.name.toLowerCase()));
    let addedCount = 0;

    data.forEach(item => {
      const name = item.name || 'Unknown Staff';
      if (existingNames.has(name.toLowerCase())) {
        console.log(`Skipping duplicate personnel: ${name}`);
        return;
      }

      const docRef = doc(collection(db, 'personnel'));
      const cleanedItem = {
        name,
        rank: item.rank || 'Firefighter',
        watch: ['A', 'B', 'C', 'D', 'Day'].includes(item.watch) ? item.watch : 'A',
        status: ['On Duty', 'Off Duty', 'Standby', 'Dispatched'].includes(item.status) ? item.status : 'Off Duty',
        assignment: item.assignment || '',
        vehicle: item.vehicle || ''
      };
      batch.set(docRef, cleanedItem);
      existingNames.add(name.toLowerCase());
      addedCount++;
    });

    if (addedCount > 0) {
      await batch.commit();
    }
  };

  const handleExport = () => {
    const exportData = items.map(({ id, ...rest }) => rest);
    const ws = utils.json_to_sheet(exportData);
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, "Personnel");
    writeFile(wb, "personnel_report.xlsx");
  };

  const handleManualAdd = async (item: any) => {
    await addDoc(collection(db, 'personnel'), item);
  };

  const handleEdit = async (item: any) => {
    if (!editingItem) return;
    const { id, ...rest } = item;
    
    // Log changes
    if (rest.status !== editingItem.status) {
      await logHistory(editingItem.id, editingItem.name, 'Status Change', editingItem.status, rest.status);
    }
    if (rest.assignment !== editingItem.assignment) {
      await logHistory(editingItem.id, editingItem.name, 'Assignment Change', editingItem.assignment, rest.assignment);
    }
    if (rest.vehicle !== editingItem.vehicle) {
      await logHistory(editingItem.id, editingItem.name, 'Vehicle Change', editingItem.vehicle, rest.vehicle);
    }

    await updateDoc(doc(db, 'personnel', editingItem.id), rest);
    setEditingItem(null);
  };

  const handleDelete = async (id: string) => {
    await deleteDoc(doc(db, 'personnel', id));
    setItemToDelete(null);
  };

  const handleManualBooking = async (item: StaffItem, bookOn: boolean) => {
    try {
      await updateDoc(doc(db, 'personnel', item.id), {
        isBookedOn: bookOn,
        status: bookOn ? 'On Duty' : 'Off Duty'
      });
      
      const logMessage = bookOn 
        ? (isAdmin ? 'On Duty (Admin Forced Booking)' : 'On Duty (Manual Booking)')
        : (isAdmin ? 'Off Duty (Admin Forced Change)' : 'Off Duty (Manual De-booking)');

      await logHistory(
        item.id, 
        item.name, 
        'Status Change', 
        item.status, 
        logMessage
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'personnel');
    }
  };

  const handleProposeSwap = async () => {
    if (!proposingSwapFor || !targetStaffId) return;
    
    const target = items.find(i => i.id === targetStaffId);
    if (!target) return;

    const request: Omit<SwapRequest, 'id'> = {
      requesterId: proposingSwapFor.id,
      requesterName: proposingSwapFor.name,
      requesterWatch: proposingSwapFor.watch,
      targetId: target.id,
      targetName: target.name,
      targetWatch: target.watch,
      status: 'Pending',
      timestamp: new Date().toISOString(),
      reason: swapReason
    };

    try {
      await addDoc(collection(db, 'swapRequests'), request);
      setProposingSwapFor(null);
      setTargetStaffId('');
      setSwapReason('');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'swapRequests');
    }
  };

  const handleApproveSwap = async (request: SwapRequest) => {
    const batch = writeBatch(db);
    
    // Update requester's watch
    batch.update(doc(db, 'personnel', request.requesterId), { watch: request.targetWatch });
    
    // Update target's watch
    batch.update(doc(db, 'personnel', request.targetId), { watch: request.requesterWatch });
    
    // Update request status
    batch.update(doc(db, 'swapRequests', request.id), { status: 'Approved' });
    
    try {
      await batch.commit();
      // Log history for both
      await logHistory(request.requesterId, request.requesterName, 'Watch Swap', `Watch ${request.requesterWatch}`, `Watch ${request.targetWatch}`);
      await logHistory(request.targetId, request.targetName, 'Watch Swap', `Watch ${request.targetWatch}`, `Watch ${request.requesterWatch}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'swapRequests');
    }
  };

  const handleRejectSwap = async (requestId: string) => {
    try {
      await updateDoc(doc(db, 'swapRequests', requestId), { status: 'Rejected' });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'swapRequests');
    }
  };
  
  const handleCancelSwap = async (requestId: string) => {
    try {
      await deleteDoc(doc(db, 'swapRequests', requestId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'swapRequests');
    }
  };

  const handleUpdateSwap = async () => {
    if (!editingSwapRequest || !targetStaffId) return;
    
    const target = items.find(i => i.id === targetStaffId);
    if (!target) return;

    try {
      await updateDoc(doc(db, 'swapRequests', editingSwapRequest.id), {
        targetId: target.id,
        targetName: target.name,
        targetWatch: target.watch,
        reason: swapReason
      });
      setEditingSwapRequest(null);
      setTargetStaffId('');
      setSwapReason('');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'swapRequests');
    }
  };

  const fields = [
    { key: 'name', label: 'Full Name', type: 'text' },
    { key: 'rank', label: 'Rank', type: 'text' },
    { key: 'watch', label: 'Watch', type: 'select', options: ['A', 'B', 'C', 'D', 'Day'] },
    { key: 'status', label: 'Status', type: 'select', options: ['On Duty', 'Off Duty', 'Standby', 'Dispatched'] },
    { key: 'assignment', label: 'Duty Assignment', type: 'text' },
    { key: 'vehicle', label: 'Vehicle/Kit Assignment', type: 'text' },
  ];

  const filterOptions = [
    { label: 'On Duty', value: 'On Duty' },
    { label: 'Off Duty', value: 'Off Duty' },
    { label: 'Standby', value: 'Standby' },
    { label: 'Dispatched', value: 'Dispatched' },
  ];

  const sortOptions = [
    { label: 'Name', value: 'name' },
    { label: 'Rank', value: 'rank' },
    { label: 'Watch', value: 'watch' },
    { label: 'Status', value: 'status' },
    { label: 'Vehicle', value: 'vehicle' },
  ];

  return (
    <div className="space-y-6 pb-20">
      <div className="flex justify-between items-center">
        <h2 className="text-3xl font-black text-on-surface uppercase tracking-tight">Staff & Rota</h2>
        <div className="flex gap-2">
          <div className="bg-surface-high p-1 rounded-lg flex gap-1">
            <button 
              onClick={() => setActiveTab('rota')}
              className={`px-4 py-2 text-[10px] font-black uppercase tracking-widest rounded-md transition-all ${
                activeTab === 'rota' ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Rota
            </button>
            <button 
              onClick={() => setActiveTab('history')}
              className={`px-4 py-2 text-[10px] font-black uppercase tracking-widest rounded-md transition-all ${
                activeTab === 'history' ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              History
            </button>
            {isAdmin && (
              <button 
                onClick={() => setActiveTab('unassigned')}
                className={`px-4 py-2 text-[10px] font-black uppercase tracking-widest rounded-md transition-all relative ${
                  activeTab === 'unassigned' ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Unassigned
                {unassignedUsers.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-primary text-white text-[8px] flex items-center justify-center rounded-full border-2 border-background">
                    {unassignedUsers.length}
                  </span>
                )}
              </button>
            )}
          </div>
          <DataManager 
            title="Staff" 
            fields={fields} 
            onUpload={handleBulkUpload} 
            onManualAdd={handleManualAdd} 
          />
        </div>
      </div>

      {activeTab === 'rota' ? (
        <>
          {/* Swap Requests Section */}
          {swapRequests.some(r => r.status === 'Pending') && (
            <div className="space-y-4 animate-in fade-in slide-in-from-top-4 duration-500">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black text-on-surface-variant uppercase tracking-[0.2em] flex items-center gap-2">
                  <ArrowLeftRight className="w-4 h-4 text-primary" />
                  Supervisor Review Required: Pending Duty Swaps
                </h3>
                <span className="px-2 py-1 bg-primary/10 text-primary text-[10px] font-black uppercase rounded animate-pulse">
                  {swapRequests.filter(r => r.status === 'Pending').length} Action Required
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {swapRequests.filter(r => r.status === 'Pending').map(request => (
                  <div key={request.id} className="card p-4 rounded-xl border-l-4 border-primary bg-primary/5 shadow-lg shadow-primary/5">
                    <div className="flex justify-between items-start">
                      <div className="space-y-2">
                        <div className="flex items-center gap-3">
                          <div className="text-center">
                            <p className="text-[10px] font-black uppercase text-on-surface-variant">From</p>
                            <p className="text-sm font-black uppercase">{request.requesterName}</p>
                            <p className="text-[10px] font-bold text-primary">Watch {request.requesterWatch}</p>
                          </div>
                          <ArrowLeftRight className="w-4 h-4 text-on-surface-variant" />
                          <div className="text-center">
                            <p className="text-[10px] font-black uppercase text-on-surface-variant">To</p>
                            <p className="text-sm font-black uppercase">{request.targetName}</p>
                            <p className="text-[10px] font-bold text-primary">Watch {request.targetWatch}</p>
                          </div>
                        </div>
                        {request.reason && (
                          <div className="bg-surface-high/50 p-2 rounded border border-white/5">
                            <p className="text-[9px] font-black uppercase text-on-surface-variant mb-1">Reason for Swap:</p>
                            <p className="text-[10px] text-on-surface italic">"{request.reason}"</p>
                          </div>
                        )}
                      </div>
                        <div className="flex gap-2">
                          {isAdmin && (
                            <>
                              <button 
                                onClick={() => {
                                  setEditingSwapRequest(request);
                                  setTargetStaffId(request.targetId);
                                  setSwapReason(request.reason || '');
                                }}
                                className="p-2 bg-surface-high text-on-surface-variant rounded-lg hover:bg-primary/10 hover:text-primary transition-colors"
                                title="Edit Swap Request"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button 
                                onClick={() => handleCancelSwap(request.id)}
                                className="p-2 bg-primary/10 text-primary rounded-lg hover:bg-primary/20 transition-colors"
                                title="Cancel Swap Request"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          <button 
                            onClick={() => handleApproveSwap(request)}
                            className="p-2 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors shadow-lg shadow-green-500/20 flex items-center gap-2"
                            title="Approve Swap"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button 
                            onClick={() => handleRejectSwap(request.id)}
                            className="p-2 bg-surface-high text-on-surface-variant rounded-lg hover:bg-primary/10 hover:text-primary transition-colors"
                            title="Reject Swap"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                    </div>
                  </div>
                ))}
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

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAndSortedItems.map((item) => {
              const hasPendingSwap = swapRequests.some(r => r.status === 'Pending' && (r.requesterId === item.id || r.targetId === item.id));
              const linkedUser = users.find(u => u.assignedPersonnelId === item.id);
              const isCurrentUser = auth.currentUser?.uid === item.uid;
              
              return (
                <div key={item.id} className={`card p-5 rounded-xl border-l-4 group transition-all ${
                  isCurrentUser ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''
                } ${hasPendingSwap ? 'border-yellow-500 bg-yellow-500/5' : 'border-primary'}`}>
                  <div className="flex justify-between items-start">
                    <div className="flex gap-4">
                      <div className="w-12 h-12 bg-surface-high rounded-full flex items-center justify-center border border-white/5 relative overflow-hidden">
                        {linkedUser ? (
                          <img src={linkedUser.photoURL} alt={item.name} className="w-full h-full object-cover" />
                        ) : (
                          <Users className="w-6 h-6 text-on-surface-variant" />
                        )}
                        {isCurrentUser && (
                          <div className="absolute bottom-0 right-0 w-4 h-4 bg-green-500 rounded-full border-2 border-surface flex items-center justify-center">
                            <BadgeCheck className="w-2 h-2 text-white" />
                          </div>
                        )}
                        {hasPendingSwap && (
                          <div className="absolute -top-1 -right-1 w-4 h-4 bg-yellow-500 rounded-full flex items-center justify-center border-2 border-surface shadow-lg">
                            <Clock className="w-2 h-2 text-white" />
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">{item.rank}</p>
                          {hasPendingSwap && (
                            <span className="text-[8px] font-black uppercase px-1 bg-yellow-500/20 text-yellow-600 rounded">Pending Swap</span>
                          )}
                        </div>
                        <h4 className="text-lg font-black uppercase tracking-tight">{item.name}</h4>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="px-2 py-0.5 bg-surface-high rounded text-[10px] font-bold uppercase tracking-widest">Watch {item.watch}</span>
                        <span className={`text-[10px] font-black uppercase tracking-widest ${
                          item.status === 'On Duty' ? 'text-green-500' : 
                          item.status === 'Dispatched' ? 'text-primary' : 'text-on-surface-variant'
                        }`}>{item.status}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button 
                      onClick={() => setProposingSwapFor(item)}
                      className="p-2 hover:bg-surface-high rounded-md transition-colors text-on-surface-variant hover:text-primary"
                      title="Propose Swap"
                    >
                      <ArrowLeftRight className="w-4 h-4" />
                    </button>
                    {(isAdmin || isCurrentUser) && (
                      <button 
                        onClick={() => handleManualBooking(item, !item.isBookedOn)}
                        className={`p-2 rounded-md transition-all ${
                          item.isBookedOn 
                            ? 'bg-primary/20 text-primary animate-pulse' 
                            : 'hover:bg-surface-high text-on-surface-variant hover:text-green-500'
                        }`}
                        title={item.isBookedOn ? 'Book Off' : 'Book On (External Shift)'}
                      >
                        {item.isBookedOn ? <BadgeCheck className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                      </button>
                    )}
                    {isAdmin && (
                      <>
                        <button 
                          onClick={() => setEditingItem(item)}
                          className="p-2 hover:bg-surface-high rounded-md transition-colors text-on-surface-variant hover:text-on-surface"
                          title="Edit Staff"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => setItemToDelete(item.id)}
                          className="p-2 hover:bg-primary/10 rounded-md transition-colors text-on-surface-variant hover:text-primary"
                          title="Delete Staff"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                
                {(item.assignment || item.vehicle) && (
                  <div className="mt-4 pt-4 border-t border-surface-high space-y-2">
                    {item.assignment && (
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                          <MapPin className="w-3 h-3" />
                          <span className="font-bold uppercase tracking-wider">{item.assignment}</span>
                        </div>
                        <BadgeCheck className="w-4 h-4 text-primary opacity-50" />
                      </div>
                    )}
                    {item.vehicle && (
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                          <Truck className="w-3 h-3" />
                          <span className="font-bold uppercase tracking-wider">{item.vehicle}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        </>
      ) : activeTab === 'history' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black text-on-surface-variant uppercase tracking-[0.2em] flex items-center gap-2">
              <HistoryIcon className="w-4 h-4 text-primary" />
              Recent Activity Log
            </h3>
          </div>
          <div className="card rounded-xl overflow-hidden border border-surface-high">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-high/50 border-b border-surface-high">
                    <th className="p-4 text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Time</th>
                    <th className="p-4 text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Staff Member</th>
                    <th className="p-4 text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Event Type</th>
                    <th className="p-4 text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Change Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-high">
                  {historyItems.map((log) => (
                    <tr key={log.id} className="hover:bg-surface-high/20 transition-colors">
                      <td className="p-4 text-[10px] font-mono text-on-surface-variant">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td className="p-4">
                        <p className="text-xs font-black uppercase">{log.staffName}</p>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-1 rounded text-[9px] font-black uppercase tracking-widest ${
                          log.type === 'Status Change' ? 'bg-blue-500/10 text-blue-500' :
                          log.type === 'Assignment Change' ? 'bg-green-500/10 text-green-500' :
                          log.type === 'Vehicle Change' ? 'bg-primary/10 text-primary' :
                          'bg-purple-500/10 text-purple-500'
                        }`}>
                          {log.type}
                        </span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-on-surface-variant line-through opacity-50">{log.oldValue}</span>
                          <ArrowLeftRight className="w-3 h-3 text-primary" />
                          <span className="font-bold text-on-surface">{log.newValue}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {historyItems.length === 0 && (
              <div className="p-12 text-center">
                <HistoryIcon className="w-12 h-12 text-on-surface-variant opacity-20 mx-auto mb-4" />
                <p className="text-sm font-black uppercase tracking-wider">No History Logged</p>
                <p className="text-xs text-on-surface-variant">Changes to staff status or assignments will appear here.</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-6 bg-yellow-500/10 rounded-xl border border-yellow-500/20">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-yellow-500/20 rounded-full flex items-center justify-center">
                <BadgeCheck className="w-6 h-6 text-yellow-600" />
              </div>
              <div>
                <h3 className="text-xl font-black uppercase tracking-tight">Admin Authorization Required</h3>
                <p className="text-xs text-on-surface-variant font-bold uppercase tracking-widest">Link authenticated users to personnel records</p>
              </div>
            </div>
            <div className="flex items-center gap-2 px-4 py-2 bg-surface-high rounded-lg border border-white/5">
              <AlertCircle className="w-4 h-4 text-yellow-600" />
              <p className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">
                {unassignedUsers.length} Pending Authorization{unassignedUsers.length !== 1 ? 's' : ''}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {unassignedUsers.map((user) => (
              <div key={user.uid} className="card p-6 rounded-xl border-l-4 border-yellow-500 group hover:bg-surface-high transition-all">
                <div className="flex gap-4">
                  <div className="w-12 h-12 bg-surface-high rounded-lg flex items-center justify-center border border-white/5 overflow-hidden">
                    <img src={user.photoURL} alt={user.displayName} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex-1">
                    <h4 className="text-lg font-black uppercase tracking-tight">{user.displayName}</h4>
                    <p className="text-xs text-on-surface-variant font-bold">{user.email}</p>
                    <button 
                      onClick={() => setLinkingUser(user)}
                      className="mt-4 w-full flex items-center justify-center gap-2 bg-primary text-white py-2 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-primary/90 transition-all shadow-lg shadow-primary/20"
                    >
                      <Plus className="w-3 h-3" />
                      Assign to Personnel
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {unassignedUsers.length === 0 && (
            <div className="card p-12 rounded-xl border-dashed border-2 border-surface-high flex flex-col items-center justify-center text-center space-y-4">
              <BadgeCheck className="w-12 h-12 text-green-500 opacity-20" />
              <div>
                <p className="text-sm font-black uppercase tracking-wider">All Users Assigned</p>
                <p className="text-xs text-on-surface-variant">No new users waiting for assignment.</p>
              </div>
            </div>
          )}
        </div>
      )}

      {filteredAndSortedItems.length === 0 && activeTab === 'rota' && !loading && (
        <div className="card p-12 rounded-xl border-dashed border-2 border-surface-high flex flex-col items-center justify-center text-center space-y-4">
          <Users className="w-12 h-12 text-on-surface-variant opacity-20" />
          <div>
            <p className="text-sm font-black uppercase tracking-wider">Rota Empty</p>
            <p className="text-xs text-on-surface-variant">Try adjusting your filters or add members to the rota.</p>
          </div>
        </div>
      )}

      {/* Propose Swap Modal */}
      {proposingSwapFor && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="card max-w-md w-full p-8 rounded-2xl border-t-4 border-primary space-y-6 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between">
              <h3 className="text-2xl font-black uppercase tracking-tight">Propose Duty Swap</h3>
              <button onClick={() => setProposingSwapFor(null)} className="p-2 hover:bg-surface-high rounded-lg">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="p-4 bg-surface-high rounded-xl border border-white/5">
                <p className="text-[10px] font-black uppercase text-on-surface-variant mb-1">Requester</p>
                <p className="text-lg font-black uppercase">{proposingSwapFor.name}</p>
                <p className="text-xs font-bold text-primary">Watch {proposingSwapFor.watch}</p>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Swap With</label>
                <select 
                  value={targetStaffId}
                  onChange={(e) => setTargetStaffId(e.target.value)}
                  className="w-full bg-surface-high border border-white/10 rounded-xl p-4 text-sm font-bold focus:ring-2 ring-primary outline-none transition-all"
                >
                  <option value="">Select Personnel...</option>
                  {items
                    .filter(i => i.id !== proposingSwapFor.id && i.watch !== proposingSwapFor.watch)
                    .map(i => (
                      <option key={i.id} value={i.id}>{i.name} (Watch {i.watch})</option>
                    ))
                  }
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Reason (Optional)</label>
                <textarea 
                  value={swapReason}
                  onChange={(e) => setSwapReason(e.target.value)}
                  placeholder="e.g. Training conflict, Personal appointment..."
                  className="w-full bg-surface-high border border-white/10 rounded-xl p-4 text-sm font-bold focus:ring-2 ring-primary outline-none transition-all min-h-[100px]"
                />
              </div>

              <button 
                onClick={handleProposeSwap}
                disabled={!targetStaffId}
                className="w-full bg-primary text-white py-4 rounded-xl font-black uppercase tracking-widest hover:bg-primary/90 transition-all shadow-lg shadow-primary/20 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Submit Request
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Swap Modal */}
      {editingSwapRequest && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="card max-w-md w-full p-8 rounded-2xl border-t-4 border-primary space-y-6 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between">
              <h3 className="text-2xl font-black uppercase tracking-tight">Edit Duty Swap</h3>
              <button onClick={() => {
                setEditingSwapRequest(null);
                setTargetStaffId('');
                setSwapReason('');
              }} className="p-2 hover:bg-surface-high rounded-lg">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="p-4 bg-surface-high rounded-xl border border-white/5">
                <p className="text-[10px] font-black uppercase text-on-surface-variant mb-1">Requester</p>
                <p className="text-lg font-black uppercase">{editingSwapRequest.requesterName}</p>
                <p className="text-xs font-bold text-primary">Watch {editingSwapRequest.requesterWatch}</p>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Swap With</label>
                <select 
                  value={targetStaffId}
                  onChange={(e) => setTargetStaffId(e.target.value)}
                  className="w-full bg-surface-high border border-white/10 rounded-xl p-4 text-sm font-bold focus:ring-2 ring-primary outline-none transition-all"
                >
                  <option value="">Select Personnel...</option>
                  {items
                    .filter(i => i.id !== editingSwapRequest.requesterId && i.watch !== editingSwapRequest.requesterWatch)
                    .map(i => (
                      <option key={i.id} value={i.id}>{i.name} (Watch {i.watch})</option>
                    ))
                  }
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Reason (Optional)</label>
                <textarea 
                  value={swapReason}
                  onChange={(e) => setSwapReason(e.target.value)}
                  placeholder="e.g. Training conflict, Personal appointment..."
                  className="w-full bg-surface-high border border-white/10 rounded-xl p-4 text-sm font-bold focus:ring-2 ring-primary outline-none transition-all min-h-[100px]"
                />
              </div>

              <button 
                onClick={handleUpdateSwap}
                disabled={!targetStaffId}
                className="w-full bg-primary text-white py-4 rounded-xl font-black uppercase tracking-widest hover:bg-primary/90 transition-all shadow-lg shadow-primary/20 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Update Request
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Link User Modal */}
      {linkingUser && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="card max-w-md w-full p-8 rounded-2xl border-t-4 border-primary space-y-6 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between">
              <h3 className="text-2xl font-black uppercase tracking-tight">Assign User to Personnel</h3>
              <button onClick={() => setLinkingUser(null)} className="p-2 hover:bg-surface-high rounded-lg">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-4 p-4 bg-surface-high rounded-xl border border-white/5">
                <img src={linkingUser.photoURL} alt={linkingUser.displayName} className="w-12 h-12 rounded-lg object-cover" />
                <div>
                  <p className="text-lg font-black uppercase leading-none">{linkingUser.displayName}</p>
                  <p className="text-xs font-bold text-on-surface-variant">{linkingUser.email}</p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Select Personnel Record</label>
                <select 
                  className="w-full bg-surface-high border border-white/10 rounded-xl p-4 text-sm font-bold focus:ring-2 ring-primary outline-none transition-all"
                  onChange={(e) => handleLinkUser(e.target.value)}
                  defaultValue=""
                >
                  <option value="" disabled>Select Personnel...</option>
                  {items
                    .filter(i => !i.uid)
                    .map(i => (
                      <option key={i.id} value={i.id}>{i.name} ({i.rank})</option>
                    ))
                  }
                </select>
                <p className="text-[10px] text-on-surface-variant font-bold italic">Only personnel records not yet linked to a user are shown.</p>
              </div>

              <div className="pt-4 border-t border-surface-high">
                <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-widest mb-2">Or Create New Record</p>
                <button 
                  onClick={() => {
                    // This would ideally open the manual add modal with some pre-filled data
                    // For now, let's just close and suggest adding manually
                    setLinkingUser(null);
                    alert("Please use the 'Add Personnel' button to create a new record for this user, then link them here.");
                  }}
                  className="w-full flex items-center justify-center gap-2 border border-dashed border-surface-high py-3 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-surface-high transition-all"
                >
                  <Plus className="w-3 h-3" />
                  Create New Personnel Record
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ManualEntryModal 
        isOpen={!!editingItem}
        onClose={() => setEditingItem(null)}
        onSubmit={handleEdit}
        fields={fields}
        title="Staff"
        initialData={editingItem}
      />
    </div>
  );
}
