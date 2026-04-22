import { useState, useEffect, useMemo } from 'react';
import { collection, onSnapshot, doc, writeBatch, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Users, BadgeCheck, ShieldAlert, Plus, X, UserPlus, AlertCircle } from 'lucide-react';

interface UserRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  assignedPersonnelId: string | null;
}

interface PersonnelItem {
  id: string;
  name: string;
  rank: string;
  uid?: string;
}

export default function AdminDashboard() {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [personnel, setPersonnel] = useState<PersonnelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [linkingUser, setLinkingUser] = useState<UserRecord | null>(null);

  useEffect(() => {
    const unsubUsers = onSnapshot(collection(db, 'users'), (snapshot) => {
      setUsers(snapshot.docs.map(doc => doc.data() as UserRecord));
      setLoading(false);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'users'));

    const unsubPersonnel = onSnapshot(collection(db, 'personnel'), (snapshot) => {
      setPersonnel(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PersonnelItem)));
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'personnel'));

    return () => {
      unsubUsers();
      unsubPersonnel();
    };
  }, []);

  const unassignedUsers = useMemo(() => {
    return users.filter(u => !u.assignedPersonnelId);
  }, [users]);

  const availablePersonnel = useMemo(() => {
    return personnel.filter(p => !p.uid);
  }, [personnel]);

  const handleLinkUser = async (personnelId: string) => {
    if (!linkingUser) return;
    
    try {
      const batch = writeBatch(db);
      
      batch.update(doc(db, 'personnel', personnelId), {
        uid: linkingUser.uid
      });
      
      batch.update(doc(db, 'users', linkingUser.uid), {
        assignedPersonnelId: personnelId
      });
      
      await batch.commit();
      setLinkingUser(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'personnel/users');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-2">
        <h2 className="text-3xl font-black text-on-surface uppercase tracking-tight">Admin Command Center</h2>
        <p className="text-xs text-on-surface-variant font-bold uppercase tracking-widest flex items-center gap-2">
          <ShieldAlert className="w-3 h-3 text-primary" />
          System Administration & User Authorization
        </p>
      </div>

      {/* Unassigned Users Section */}
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-yellow-500/10 rounded-lg flex items-center justify-center">
              <UserPlus className="w-5 h-5 text-yellow-600" />
            </div>
            <div>
              <h3 className="text-lg font-black uppercase tracking-tight">Pending Authorizations</h3>
              <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-widest">Users waiting to be linked to personnel records</p>
            </div>
          </div>
          <div className="px-3 py-1 bg-yellow-500/10 rounded-full border border-yellow-500/20">
            <span className="text-[10px] font-black text-yellow-700 uppercase tracking-widest">
              {unassignedUsers.length} Pending
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {unassignedUsers.map((user) => (
            <div key={user.uid} className="card p-6 rounded-xl border-l-4 border-yellow-500 hover:bg-surface-high transition-all group">
              <div className="flex gap-4">
                <div className="w-14 h-14 bg-surface-high rounded-xl flex items-center justify-center border border-white/5 overflow-hidden shadow-inner">
                  <img src={user.photoURL} alt={user.displayName} className="w-full h-full object-cover" />
                </div>
                <div className="flex-1">
                  <h4 className="text-lg font-black uppercase tracking-tight leading-tight">{user.displayName}</h4>
                  <p className="text-[10px] text-on-surface-variant font-bold truncate mb-4">{user.email}</p>
                  <button 
                    onClick={() => setLinkingUser(user)}
                    className="w-full flex items-center justify-center gap-2 bg-primary text-white py-2.5 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-primary/90 transition-all shadow-lg shadow-primary/20"
                  >
                    <Plus className="w-3 h-3" />
                    Authorize & Assign
                  </button>
                </div>
              </div>
            </div>
          ))}

          {unassignedUsers.length === 0 && (
            <div className="col-span-full card p-12 rounded-xl border-dashed border-2 border-surface-high flex flex-col items-center justify-center text-center space-y-4">
              <BadgeCheck className="w-12 h-12 text-green-500 opacity-20" />
              <div>
                <p className="text-sm font-black uppercase tracking-wider">All Users Authorized</p>
                <p className="text-xs text-on-surface-variant">No new users waiting for personnel assignment.</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Admin Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-6 rounded-xl border-t-2 border-primary">
          <p className="text-[10px] font-black uppercase text-on-surface-variant mb-1">Total Users</p>
          <p className="text-3xl font-black">{users.length}</p>
        </div>
        <div className="card p-6 rounded-xl border-t-2 border-primary">
          <p className="text-[10px] font-black uppercase text-on-surface-variant mb-1">Total Personnel</p>
          <p className="text-3xl font-black">{personnel.length}</p>
        </div>
        <div className="card p-6 rounded-xl border-t-2 border-primary">
          <p className="text-[10px] font-black uppercase text-on-surface-variant mb-1">Unlinked Records</p>
          <p className="text-3xl font-black text-yellow-600">{availablePersonnel.length}</p>
        </div>
      </div>

      {/* Link User Modal */}
      {linkingUser && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="card max-w-md w-full p-8 rounded-2xl border-t-4 border-primary space-y-6 animate-in zoom-in-95 duration-200 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
                  <UserPlus className="w-5 h-5 text-primary" />
                </div>
                <h3 className="text-2xl font-black uppercase tracking-tight">Assign Profile</h3>
              </div>
              <button onClick={() => setLinkingUser(null)} className="p-2 hover:bg-surface-high rounded-lg transition-colors">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-4 p-4 bg-surface-high rounded-xl border border-white/5">
                <img src={linkingUser.photoURL} alt={linkingUser.displayName} className="w-14 h-14 rounded-lg object-cover shadow-lg" />
                <div>
                  <p className="text-lg font-black uppercase leading-none mb-1">{linkingUser.displayName}</p>
                  <p className="text-xs font-bold text-on-surface-variant">{linkingUser.email}</p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Select Personnel Record</label>
                <select 
                  className="w-full bg-surface-high border border-white/10 rounded-xl p-4 text-sm font-bold focus:ring-2 ring-primary outline-none transition-all appearance-none cursor-pointer"
                  onChange={(e) => handleLinkUser(e.target.value)}
                  defaultValue=""
                >
                  <option value="" disabled>Select Personnel...</option>
                  {availablePersonnel.map(p => (
                    <option key={p.id} value={p.id}>{p.name} ({p.rank})</option>
                  ))}
                </select>
                <div className="flex items-start gap-2 p-3 bg-primary/5 rounded-lg border border-primary/10">
                  <AlertCircle className="w-3 h-3 text-primary mt-0.5" />
                  <p className="text-[9px] text-on-surface-variant font-bold uppercase leading-relaxed">
                    Linking this user will grant them access to their personalized duty profile and training records.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
