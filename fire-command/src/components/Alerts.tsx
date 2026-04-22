import { useState, useEffect } from 'react';
import { collection, onSnapshot, addDoc, deleteDoc, doc, updateDoc, query, where, orderBy, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, auth } from '../firebase';
import { Bell, ShieldAlert, Clock, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';
import DataManager from './DataManager';

interface AlertItem {
  id: string;
  title: string;
  message: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  timestamp: string;
  active: boolean;
}

export default function Alerts() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!auth.currentUser) return;

    const q = query(
      collection(db, 'alerts'),
      orderBy('timestamp', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as AlertItem));
      setAlerts(data);
      setLoading(false);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'alerts'));

    return () => unsubscribe();
  }, []);

  const handleBulkUpload = async (data: any[]) => {
    const batch = writeBatch(db);
    data.forEach(item => {
      const docRef = doc(collection(db, 'alerts'));
      batch.set(docRef, {
        ...item,
        active: item.active === 'true' || item.active === true,
        timestamp: item.timestamp || new Date().toISOString()
      });
    });
    await batch.commit();
  };

  const handleManualAdd = async (item: any) => {
    await addDoc(collection(db, 'alerts'), {
      ...item,
      active: true,
      timestamp: new Date().toISOString()
    });
  };

  const toggleAlertStatus = async (id: string, currentStatus: boolean) => {
    try {
      await updateDoc(doc(db, 'alerts', id), { active: !currentStatus });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `alerts/${id}`);
    }
  };

  const deleteAlert = async (id: string) => {
    if (confirm('Delete this alert permanently?')) {
      try {
        await deleteDoc(doc(db, 'alerts', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `alerts/${id}`);
      }
    }
  };

  const getSeverityStyles = (severity: string) => {
    switch (severity) {
      case 'Critical': return 'bg-primary/10 text-primary border-primary';
      case 'High': return 'bg-orange-500/10 text-orange-500 border-orange-500';
      case 'Medium': return 'bg-yellow-500/10 text-yellow-500 border-yellow-500';
      case 'Low': return 'bg-blue-500/10 text-blue-500 border-blue-500';
      default: return 'bg-surface-high text-on-surface-variant border-surface-high';
    }
  };

  const fields = [
    { key: 'title', label: 'Alert Title', type: 'text' },
    { key: 'message', label: 'Detailed Message', type: 'text' },
    { key: 'severity', label: 'Severity', type: 'select', options: ['Critical', 'High', 'Medium', 'Low'] },
  ];

  const isAdmin = auth.currentUser?.email === 'Ryanbroster1989@gmail.com';

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div className="space-y-1">
          <h2 className="text-3xl font-black text-on-surface uppercase tracking-tight">System Alerts</h2>
          <p className="text-xs text-on-surface-variant font-bold uppercase tracking-widest">Real-time critical notifications</p>
        </div>
        <div className="flex items-center gap-4">
          {isAdmin && (
            <DataManager 
              title="Alert" 
              fields={fields} 
              onUpload={handleBulkUpload} 
              onManualAdd={handleManualAdd} 
            />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {alerts.map((alert) => (
          <div 
            key={alert.id} 
            className={`card p-5 rounded-xl border-l-4 transition-all ${
              alert.active ? 'opacity-100 scale-100' : 'opacity-60 grayscale-[0.5]'
            } ${getSeverityStyles(alert.severity)}`}
          >
            <div className="flex justify-between items-start gap-4">
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-3">
                  <span className={`px-2 py-0.5 border rounded text-[10px] font-black uppercase tracking-widest ${getSeverityStyles(alert.severity)}`}>
                    {alert.severity}
                  </span>
                  <div className="flex items-center gap-1 text-[10px] text-on-surface-variant font-mono">
                    <Clock className="w-3 h-3" />
                    <span>{alert.timestamp}</span>
                  </div>
                </div>
                
                <h4 className="text-xl font-black uppercase tracking-tight">{alert.title}</h4>
                <p className="text-sm text-on-surface-variant leading-relaxed">{alert.message}</p>
              </div>

              {isAdmin && (
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => toggleAlertStatus(alert.id, alert.active)}
                    className={`p-2 rounded-md transition-all ${
                      alert.active 
                        ? 'bg-green-500/10 text-green-500 hover:bg-green-500/20' 
                        : 'bg-surface-high text-on-surface-variant hover:text-on-surface'
                    }`}
                    title={alert.active ? "Mark as Resolved" : "Reactivate Alert"}
                  >
                    {alert.active ? <CheckCircle2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
                  </button>
                  <button 
                    onClick={() => deleteAlert(alert.id)}
                    className="p-2 hover:bg-primary/10 rounded-md transition-colors text-on-surface-variant hover:text-primary"
                    title="Delete Alert"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}

        {alerts.length === 0 && !loading && (
          <div className="card p-12 rounded-xl border-dashed border-2 border-surface-high flex flex-col items-center justify-center text-center space-y-4">
            <ShieldAlert className="w-12 h-12 text-on-surface-variant opacity-20" />
            <div>
              <p className="text-sm font-black uppercase tracking-wider">No Active Alerts</p>
              <p className="text-xs text-on-surface-variant">System is currently clear of critical notifications.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
