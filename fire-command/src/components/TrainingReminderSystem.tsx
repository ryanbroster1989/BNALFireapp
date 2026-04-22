import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where, addDoc, getDocs, doc, setDoc, getDoc, orderBy, limit } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { format, addDays, isSameDay } from 'date-fns';
import { Bell, X } from 'lucide-react';

export default function TrainingReminderSystem() {
  const [toast, setToast] = useState<{ title: string; message: string; id: string } | null>(null);

  useEffect(() => {
    if (!auth.currentUser) return;

    // 1. Request Notification Permission
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }

    // 2. Monitor for NEW alerts targeting this user or general broadcasts
    const alertsRef = collection(db, 'alerts');
    const q = query(
      alertsRef, 
      where('active', '==', true),
      orderBy('timestamp', 'desc'),
      limit(5)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const alert = change.doc.data();
          const isTargeted = alert.targetUserId === auth.currentUser?.uid || alert.target === 'On Duty Staff';
          
          // Only notify for alerts created in the last minute to avoid spamming old alerts on mount
          const alertTime = new Date(alert.timestamp).getTime();
          const now = new Date().getTime();
          
          if (isTargeted && (now - alertTime) < 60000) {
            // Browser Notification
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification(alert.title, {
                body: alert.message,
                icon: '/logo.png'
              });
            }

            // In-app Toast
            setToast({
              title: alert.title,
              message: alert.message,
              id: change.doc.id
            });

            // Auto-hide toast
            setTimeout(() => setToast(null), 8000);
          }
        }
      });
    });

    // 3. Daily Reminder Check (4:30 PM)
    const checkReminders = async () => {
      const now = new Date();
      const ukTimeStr = now.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour12: false });
      const [hours, minutes] = ukTimeStr.split(':').map(Number);
      
      if (hours < 16 || (hours === 16 && minutes < 30)) return;

      const tomorrow = addDays(now, 1);
      const tomorrowStr = format(tomorrow, 'yyyy-MM-dd');
      const todayStr = format(now, 'yyyy-MM-dd');

      try {
        const sessionsRef = collection(db, 'trainingSessions');
        const sq = query(sessionsRef, where('date', '==', tomorrowStr));
        const snapshot = await getDocs(sq);

        for (const sessionDoc of snapshot.docs) {
          const session = sessionDoc.data();
          const sessionId = sessionDoc.id;
          
          const reminderKey = `reminder_${sessionId}_${todayStr}`;
          const reminderRef = doc(db, 'systemFlags', reminderKey);
          const reminderSnap = await getDoc(reminderRef);

          if (!reminderSnap.exists()) {
            if (session.attendees && session.attendees.length > 0) {
              for (const userId of session.attendees) {
                await addDoc(collection(db, 'alerts'), {
                  title: 'TRAINING REMINDER',
                  message: `Reminder: You have a training session "${session.title}" tomorrow at ${session.time} (${session.location}).`,
                  severity: 'High',
                  timestamp: new Date().toISOString(),
                  active: true,
                  type: 'training_reminder',
                  targetUserId: userId,
                  sessionId: sessionId
                });
              }
            }

            await setDoc(reminderRef, {
              sentAt: new Date().toISOString(),
              sessionId,
              date: todayStr
            });
          }
        }
      } catch (error) {
        console.error('Reminder system error:', error);
      }
    };

    checkReminders();
    const interval = setInterval(checkReminders, 15 * 60 * 1000);
    
    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, []);

  if (!toast) return null;

  return (
    <div className="fixed top-20 right-4 z-[1000] w-full max-w-sm animate-in slide-in-from-right-8 duration-500">
      <div className="card p-4 rounded-xl border-l-4 border-primary shadow-2xl bg-surface/95 backdrop-blur-md relative overflow-hidden group">
        <div className="absolute top-0 right-0 p-1">
          <button onClick={() => setToast(null)} className="p-1 hover:bg-surface-high rounded-md transition-colors">
            <X className="w-4 h-4 text-on-surface-variant" />
          </button>
        </div>
        
        <div className="flex gap-4">
          <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center flex-shrink-0">
            <Bell className="w-5 h-5 text-primary animate-tada" />
          </div>
          <div className="space-y-1">
            <h4 className="text-xs font-black uppercase tracking-widest text-primary">New Notification</h4>
            <p className="text-sm font-black uppercase tracking-tight leading-none">{toast.title}</p>
            <p className="text-xs text-on-surface-variant line-clamp-2">{toast.message}</p>
          </div>
        </div>
        
        <div className="absolute bottom-0 left-0 h-1 bg-primary/20 w-full">
          <div className="h-full bg-primary animate-progress-shrink" />
        </div>
      </div>
    </div>
  );
}
