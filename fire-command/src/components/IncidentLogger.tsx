import { useState, useEffect, useMemo } from 'react';
import { collection, onSnapshot, addDoc, deleteDoc, doc, writeBatch, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, auth } from '../firebase';
import { Trash2, Edit2, Flame, Clock, MapPin, AlertCircle, CheckCircle2, Plus, FileText } from 'lucide-react';
import DataManager from './DataManager';
import ManualEntryModal from './ManualEntryModal';
import FilterSortControls from './FilterSortControls';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface IncidentItem {
  id: string;
  incidentId: string;
  date: string;
  shift: 'A' | 'B' | 'C' | 'D';
  timeStart: string;
  timeStop: string;
  teamMembers: string;
  officerInCharge: string;
  location: string;
  situation: string;
  actions: string;
  otherActions?: string;
  otherComments?: string;
  radioChannel?: string;
  externalFireServiceRequested: 'Yes' | 'No';
  handoverName?: string;
  handoverTime?: string;
  rollCall: 'Y' | 'N';
  allClear: 'Y' | 'N';
  firePanelsReset: 'Y' | 'N';
  callOutContractor: 'Y' | 'N';
  baBriefComplete: 'Y' | 'N';
  incidentReportGatehouse: 'Y' | 'N';
  bellsReinstated: 'Y' | 'N';
  callOutSpecialist: 'Y' | 'N';
  adverseEventCreated: 'Y' | 'N';
  gasIsolated: boolean;
  sprinklersIsolated: boolean;
  electricIsolated: boolean;
  co2Isolated: boolean;
  siteBellsIsolated: boolean;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  status: 'Active' | 'En Route' | 'Resolved';
  type: string;
  timestamp: string;
  authorUid?: string;
  authorName?: string;
}

export default function IncidentLogger({ isAdmin }: { isAdmin: boolean }) {
  const [items, setItems] = useState<IncidentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingItem, setEditingItem] = useState<IncidentItem | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);

  // Filter & Sort State
  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('timestamp');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    if (!auth.currentUser) return;

    const unsubscribe = onSnapshot(collection(db, 'incidents'), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as IncidentItem));
      setItems(data);
      setLoading(false);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'incidents'));

    return () => unsubscribe();
  }, []);

  const filteredAndSortedItems = useMemo(() => {
    let result = [...items];

    // Filter
    if (filter !== 'all') {
      if (filter === 'my-logs') {
        result = result.filter(item => item.authorUid === auth.currentUser?.uid);
      } else {
        result = result.filter(item => item.status === filter);
      }
    }

    // Sort
    result.sort((a, b) => {
      const valA = (a[sortBy as keyof IncidentItem] || '').toString().toLowerCase();
      const valB = (b[sortBy as keyof IncidentItem] || '').toString().toLowerCase();
      
      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });

    return result;
  }, [items, filter, sortBy, sortOrder]);

  const generatePDF = (item: IncidentItem) => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    // Header
    doc.setFillColor(239, 68, 68); // primary color (red-500)
    doc.rect(0, 0, pageWidth, 40, 'F');
    
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(24);
    doc.setFont('helvetica', 'bold');
    doc.text('INCIDENT COMMAND LOG', 20, 25);
    
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`Incident ID: ${item.incidentId}`, 20, 33);
    doc.text(`Date: ${item.date}`, pageWidth - 60, 33);

    // General Info Table
    autoTable(doc, {
      startY: 50,
      head: [['General Information', 'Details']],
      body: [
        ['Shift', item.shift],
        ['Time Start', item.timeStart],
        ['Time Stop', item.timeStop],
        ['Officer in Charge', item.officerInCharge],
        ['Team Members', item.teamMembers],
        ['Location', item.location],
        ['Type', item.type],
        ['Severity', item.severity],
        ['Status', item.status],
      ],
      theme: 'striped',
      headStyles: { fillColor: [51, 65, 85] }, // slate-700
    });

    // Situation & Actions
    const finalY = (doc as any).lastAutoTable.finalY || 50;
    
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('Situation', 20, finalY + 15);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    const situationLines = doc.splitTextToSize(item.situation, pageWidth - 40);
    doc.text(situationLines, 20, finalY + 22);

    const situationHeight = situationLines.length * 5;
    
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('Actions Taken', 20, finalY + 22 + situationHeight + 10);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    const actionLines = doc.splitTextToSize(item.actions, pageWidth - 40);
    doc.text(actionLines, 20, finalY + 22 + situationHeight + 17);

    const actionsHeight = actionLines.length * 5;
    let currentY = finalY + 22 + situationHeight + 17 + actionsHeight + 10;

    // Checklists
    autoTable(doc, {
      startY: currentY,
      head: [['Operational Checklist', 'Status']],
      body: [
        ['Roll Call Complete', item.rollCall],
        ['All Clear Given', item.allClear],
        ['Fire Panels Reset', item.firePanelsReset],
        ['Call Out Contractor', item.callOutContractor],
        ['BA Brief Complete', item.baBriefComplete],
        ['Incident Report Gatehouse', item.incidentReportGatehouse],
        ['Bells Reinstated', item.bellsReinstated],
        ['Call Out Specialist', item.callOutSpecialist],
        ['Adverse Event Created', item.adverseEventCreated],
      ],
      theme: 'grid',
      headStyles: { fillColor: [51, 65, 85] },
    });

    currentY = (doc as any).lastAutoTable.finalY + 10;

    // Isolations
    autoTable(doc, {
      startY: currentY,
      head: [['System Isolations', 'Status']],
      body: [
        ['Gas Isolated', item.gasIsolated ? 'Yes' : 'No'],
        ['Sprinklers Isolated', item.sprinklersIsolated ? 'Yes' : 'No'],
        ['Electric Isolated', item.electricIsolated ? 'Yes' : 'No'],
        ['CO2 Isolated', item.co2Isolated ? 'Yes' : 'No'],
        ['Site Bells Isolated', item.siteBellsIsolated ? 'Yes' : 'No'],
      ],
      theme: 'grid',
      headStyles: { fillColor: [51, 65, 85] },
    });

    currentY = (doc as any).lastAutoTable.finalY + 10;

    // Handover
    if (item.handoverName) {
      autoTable(doc, {
        startY: currentY,
        head: [['Handover Information', 'Details']],
        body: [
          ['External Fire Service Requested', item.externalFireServiceRequested],
          ['Handover To', item.handoverName],
          ['Handover Time', item.handoverTime || 'N/A'],
          ['Radio Channel', item.radioChannel || 'N/A'],
        ],
        theme: 'striped',
        headStyles: { fillColor: [51, 65, 85] },
      });
    }

    doc.save(`Incident_Report_${item.incidentId}.pdf`);
  };

  const handleBulkUpload = async (data: any[]) => {
    const batch = writeBatch(db);
    data.forEach(item => {
      const docRef = doc(collection(db, 'incidents'));
      const cleanedItem = {
        incidentId: item.incidentId || `INC-${Date.now()}`,
        date: item.date || new Date().toISOString().split('T')[0],
        shift: ['A', 'B', 'C', 'D'].includes(item.shift) ? item.shift : 'A',
        timeStart: item.timeStart || '00:00',
        timeStop: item.timeStop || '00:00',
        officerInCharge: item.officerInCharge || 'Unknown',
        location: item.location || 'Unknown Location',
        type: item.type || 'General Incident',
        severity: ['Critical', 'High', 'Medium', 'Low'].includes(item.severity) ? item.severity : 'Medium',
        status: ['Active', 'En Route', 'Resolved'].includes(item.status) ? item.status : 'Active',
        teamMembers: item.teamMembers || '',
        situation: item.situation || '',
        actions: item.actions || '',
        otherActions: item.otherActions || '',
        otherComments: item.otherComments || '',
        radioChannel: item.radioChannel || '',
        externalFireServiceRequested: ['Yes', 'No'].includes(item.externalFireServiceRequested) ? item.externalFireServiceRequested : 'No',
        rollCall: ['Y', 'N'].includes(item.rollCall) ? item.rollCall : 'N',
        allClear: ['Y', 'N'].includes(item.allClear) ? item.allClear : 'N',
        firePanelsReset: ['Y', 'N'].includes(item.firePanelsReset) ? item.firePanelsReset : 'N',
        callOutContractor: ['Y', 'N'].includes(item.callOutContractor) ? item.callOutContractor : 'N',
        baBriefComplete: ['Y', 'N'].includes(item.baBriefComplete) ? item.baBriefComplete : 'N',
        incidentReportGatehouse: ['Y', 'N'].includes(item.incidentReportGatehouse) ? item.incidentReportGatehouse : 'N',
        bellsReinstated: ['Y', 'N'].includes(item.bellsReinstated) ? item.bellsReinstated : 'N',
        callOutSpecialist: ['Y', 'N'].includes(item.callOutSpecialist) ? item.callOutSpecialist : 'N',
        adverseEventCreated: ['Y', 'N'].includes(item.adverseEventCreated) ? item.adverseEventCreated : 'N',
        gasIsolated: !!item.gasIsolated,
        sprinklersIsolated: !!item.sprinklersIsolated,
        electricIsolated: !!item.electricIsolated,
        co2Isolated: !!item.co2Isolated,
        siteBellsIsolated: !!item.siteBellsIsolated,
        handoverName: item.handoverName || '',
        handoverTime: item.handoverTime || '',
        timestamp: item.timestamp || new Date().toISOString()
      };
      batch.set(docRef, cleanedItem);
    });
    await batch.commit();
  };

  const handleManualAdd = async (item: any) => {
    const newItem = {
      ...item,
      timestamp: item.timestamp || new Date().toISOString(),
      authorUid: auth.currentUser?.uid || 'System',
      authorName: auth.currentUser?.displayName || 'Unknown User'
    };
    await addDoc(collection(db, 'incidents'), newItem);
  };

  const handleEdit = async (item: any) => {
    if (!editingItem) return;
    const { id, ...rest } = item;
    await updateDoc(doc(db, 'incidents', editingItem.id), rest);
    setEditingItem(null);
  };

  const handleDelete = async (id: string) => {
    if (confirm('Delete this incident log?')) {
      await deleteDoc(doc(db, 'incidents', id));
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'Critical': return 'text-primary border-primary';
      case 'High': return 'text-orange-500 border-orange-500';
      case 'Medium': return 'text-yellow-500 border-yellow-500';
      case 'Low': return 'text-blue-500 border-blue-500';
      default: return 'text-on-surface-variant border-surface-high';
    }
  };

  const fields = [
    { key: 'incidentId', label: 'Incident ID', type: 'text', optional: true },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'shift', label: 'Shift', type: 'select', options: ['A', 'B', 'C', 'D'], optional: true },
    { key: 'timeStart', label: 'Time Start', type: 'time', optional: true },
    { key: 'timeStop', label: 'Time Stop', type: 'time', optional: true },
    { key: 'officerInCharge', label: 'Officer in Charge', type: 'text', optional: true },
    { key: 'location', label: 'Location', type: 'text' },
    { key: 'type', label: 'Incident Type (e.g. Fire, Leak)', type: 'text' },
    { key: 'severity', label: 'Severity', type: 'select', options: ['Critical', 'High', 'Medium', 'Low'] },
    { key: 'status', label: 'Status', type: 'select', options: ['Active', 'En Route', 'Resolved'] },
    { key: 'teamMembers', label: 'Team Members', type: 'textarea', optional: true },
    { key: 'situation', label: 'Situation', type: 'textarea', optional: true },
    { key: 'actions', label: 'Actions', type: 'textarea', optional: true },
    { key: 'otherActions', label: 'Other Actions (if needed)', type: 'textarea', optional: true },
    { key: 'otherComments', label: 'Other Comments', type: 'textarea', optional: true },
    { key: 'radioChannel', label: 'Radio Channel', type: 'text', optional: true },
    { key: 'externalFireServiceRequested', label: 'External Fire Service Requested', type: 'select', options: ['Yes', 'No'], optional: true },
    
    // Checklist Section
    { key: 'rollCall', label: 'Roll Call from Fire Marshal', type: 'select', options: ['Y', 'N'], optional: true },
    { key: 'allClear', label: 'All Clear to Gatehouse', type: 'select', options: ['Y', 'N'], optional: true },
    { key: 'firePanelsReset', label: 'Fire Panels Reset', type: 'select', options: ['Y', 'N'], optional: true },
    { key: 'callOutContractor', label: 'Call out to Fire Systems Contractor', type: 'select', options: ['Y', 'N'], optional: true },
    { key: 'baBriefComplete', label: 'BA Brief log complete', type: 'select', options: ['Y', 'N'], optional: true },
    { key: 'incidentReportGatehouse', label: 'Incident report from Gatehouse', type: 'select', options: ['Y', 'N'], optional: true },
    { key: 'bellsReinstated', label: 'Bells reinstated', type: 'select', options: ['Y', 'N'], optional: true },
    { key: 'callOutSpecialist', label: 'Call out to Fire specialist', type: 'select', options: ['Y', 'N'], optional: true },
    { key: 'adverseEventCreated', label: 'Adverse Event created', type: 'select', options: ['Y', 'N'], optional: true },

    // Isolation Section
    { key: 'gasIsolated', label: 'Gas Isolated', type: 'checkbox' },
    { key: 'sprinklersIsolated', label: 'Sprinklers Isolated', type: 'checkbox' },
    { key: 'electricIsolated', label: 'Electric Isolated', type: 'checkbox' },
    { key: 'co2Isolated', label: 'Co2 Isolated', type: 'checkbox' },
    { key: 'siteBellsIsolated', label: 'Site Bells Isolated', type: 'checkbox' },

    // Handover Section
    { key: 'handoverName', label: 'Handover Name', type: 'text', optional: true },
    { key: 'handoverTime', label: 'Handover Time', type: 'time', optional: true },
  ];

  const filterOptions = [
    { label: 'Active', value: 'Active' },
    { label: 'En Route', value: 'En Route' },
    { label: 'Resolved', value: 'Resolved' },
    { label: 'My Logs', value: 'my-logs' },
  ];

  const sortOptions = [
    { label: 'Timestamp', value: 'timestamp' },
    { label: 'Severity', value: 'severity' },
    { label: 'Type', value: 'type' },
    { label: 'Status', value: 'status' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-3xl font-black text-on-surface uppercase tracking-tight">Incident Logger</h2>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setIsAddingNew(true)}
            className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-md text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all shadow-lg shadow-primary/20"
          >
            <Plus className="w-4 h-4" />
            Log New Incident
          </button>
          {isAdmin && (
            <DataManager 
              title="Incident" 
              fields={fields} 
              onUpload={handleBulkUpload} 
              onManualAdd={handleManualAdd} 
            />
          )}
        </div>
      </div>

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

      <div className="space-y-4">
        {filteredAndSortedItems.map((item) => (
          <div key={item.id} className="card p-5 rounded-xl border-l-4 border-primary group flex flex-col md:flex-row md:items-center gap-6">
            <div className="flex-1 space-y-3">
              <div className="flex items-center gap-3">
                <span className={`px-2 py-0.5 border rounded text-[10px] font-black uppercase tracking-widest ${getSeverityColor(item.severity)}`}>
                  {item.severity}
                </span>
                <span className="text-xs text-on-surface-variant font-mono">#{item.incidentId}</span>
              </div>
              
              <h4 className="text-xl font-black uppercase tracking-tight">{item.type}</h4>
              
              <div className="flex flex-wrap gap-6 text-xs text-on-surface-variant font-bold uppercase tracking-wider">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4" />
                  <span>{item.location}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4" />
                  <span>{item.timestamp}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-6 border-t md:border-t-0 md:border-l border-surface-high pt-4 md:pt-0 md:pl-6">
              <div className="flex flex-col items-center gap-1 min-w-[100px]">
                <p className="text-[10px] text-on-surface-variant uppercase font-black tracking-widest">Status</p>
                <div className="flex items-center gap-2">
                  {item.status === 'Resolved' ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <AlertCircle className="w-4 h-4 text-primary animate-pulse" />}
                  <span className={`text-xs font-black uppercase tracking-widest ${item.status === 'Resolved' ? 'text-green-500' : 'text-primary'}`}>
                    {item.status}
                  </span>
                </div>
                {item.authorName && (
                  <p className="text-[8px] text-on-surface-variant uppercase font-bold mt-1">Logged by: {item.authorName}</p>
                )}
              </div>

              <div className="flex gap-2">
                <button 
                  onClick={() => generatePDF(item)}
                  className="p-2 hover:bg-surface-high rounded-md transition-colors text-on-surface-variant hover:text-primary"
                  title="Download PDF Report"
                >
                  <FileText className="w-5 h-5" />
                </button>
                {isAdmin && (
                  <>
                    <button 
                      onClick={() => setEditingItem(item)}
                      className="p-2 hover:bg-surface-high rounded-md transition-colors text-on-surface-variant hover:text-on-surface"
                    >
                      <Edit2 className="w-5 h-5" />
                    </button>
                    <button 
                      onClick={() => handleDelete(item.id)}
                      className="p-2 hover:bg-primary/10 rounded-md transition-colors text-on-surface-variant hover:text-primary"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {filteredAndSortedItems.length === 0 && !loading && (
        <div className="card p-12 rounded-xl border-dashed border-2 border-surface-high flex flex-col items-center justify-center text-center space-y-4">
          <Flame className="w-12 h-12 text-on-surface-variant opacity-20" />
          <div>
            <p className="text-sm font-black uppercase tracking-wider">No Incidents Logged</p>
            <p className="text-xs text-on-surface-variant">Try adjusting your filters or log a new incident.</p>
          </div>
        </div>
      )}

      <ManualEntryModal 
        isOpen={isAddingNew || !!editingItem}
        onClose={() => {
          setIsAddingNew(false);
          setEditingItem(null);
        }}
        onSubmit={editingItem ? handleEdit : handleManualAdd}
        fields={fields}
        title="Incident"
        initialData={editingItem}
      />
    </div>
  );
}
