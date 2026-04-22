import React, { useState } from 'react';
import { Upload, Plus, X, AlertCircle, FileText, Trash2, Download } from 'lucide-react';
import ManualEntryModal from './ManualEntryModal';
import { read, utils } from 'xlsx';

interface DataManagerProps {
  onUpload: (data: any[]) => Promise<void>;
  onManualAdd: (item: any) => Promise<void>;
  onExport?: () => void;
  fields: { key: string; label: string; type: string; options?: string[] }[];
  title: string;
}

export default function DataManager({ onUpload, onManualAdd, onExport, fields, title }: DataManagerProps) {
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const processFile = (file: File) => {
    const reader = new FileReader();
    const isExcel = file.name.endsWith('.xlsx') || file.name.endsWith('.xls');

    reader.onload = (event) => {
      try {
        if (isExcel) {
          const data = new Uint8Array(event.target?.result as ArrayBuffer);
          const workbook = read(data, { type: 'array' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          const csv = utils.sheet_to_csv(worksheet);
          setBulkText(csv);
        } else {
          setBulkText(event.target?.result as string);
        }
        setError(null);
      } catch (err) {
        setError('Failed to read file. Ensure it is a valid CSV or Excel file.');
      }
    };

    if (isExcel) {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const downloadTemplate = () => {
    const headers = fields.map(f => f.label).join(',');
    const example = fields.map(f => f.options ? f.options[0] : 'Example Data').join(',');
    const blob = new Blob([`${headers}\n${example}`], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase()}_template.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const handleBulkUpload = async () => {
    setLoading(true);
    setError(null);
    try {
      const trimmedText = bulkText.trim();
      if (!trimmedText) throw new Error('No data found to upload.');

      // Use xlsx to parse the text (it handles CSV robustly)
      // We use sheet_to_json with header: 1 to get an array of arrays
      const workbook = read(trimmedText, { type: 'string' });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const rows = utils.sheet_to_json(worksheet, { header: 1 }) as any[][];
      
      if (rows.length < 2) {
        throw new Error('No data found. Ensure you have a header row and at least one data row.');
      }
      
      const rawHeaders = rows[0].map(h => String(h || '').trim());
      
      // Map headers to keys (support both key and label)
      const headerMap = rawHeaders.map(header => {
        const field = fields.find(f => 
          f.key.toLowerCase() === header.toLowerCase() || 
          f.label.toLowerCase() === header.toLowerCase()
        );
        return field ? field.key : null;
      });

      if (headerMap.every(h => h === null)) {
        throw new Error(`No matching headers found. Expected columns like: ${fields.map(f => f.label).join(', ')}`);
      }

      const data = rows.slice(1).map((row) => {
        const obj: any = {};
        let hasData = false;
        
        headerMap.forEach((key, index) => {
          if (key) {
            const val = row[index];
            obj[key] = val !== undefined && val !== null ? String(val).trim() : '';
            if (obj[key]) hasData = true;
          }
        });

        return hasData ? obj : null;
      }).filter(item => item !== null);

      if (data.length === 0) {
        throw new Error('No valid data rows found after parsing. Ensure your data rows are not empty.');
      }

      await onUpload(data);
      setIsBulkOpen(false);
      setBulkText('');
    } catch (err) {
      console.error('Upload error:', err);
      setError(err instanceof Error ? err.message : 'Failed to parse or upload data. Ensure format is correct.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex gap-4 mb-6">
      {onExport && (
        <button 
          onClick={onExport}
          className="flex items-center gap-2 px-4 py-2 bg-surface-high border border-white/10 rounded-md text-xs font-bold uppercase tracking-wider hover:bg-surface transition-colors"
        >
          <Download className="w-4 h-4" />
          Export Data
        </button>
      )}
      <button 
        onClick={() => setIsBulkOpen(true)}
        className="flex items-center gap-2 px-4 py-2 bg-surface-high border border-white/10 rounded-md text-xs font-bold uppercase tracking-wider hover:bg-surface transition-colors"
      >
        <Upload className="w-4 h-4" />
        Bulk Upload
      </button>
      <button 
        onClick={() => setIsManualOpen(true)}
        className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-md text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-colors shadow-lg shadow-primary/20"
      >
        <Plus className="w-4 h-4" />
        Add Item
      </button>

      {/* Bulk Upload Modal */}
      {isBulkOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="card w-full max-w-2xl p-6 rounded-xl space-y-4">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-primary/10 rounded flex items-center justify-center">
                  <Upload className="w-4 h-4 text-primary" />
                </div>
                <h3 className="text-lg font-black uppercase tracking-tight">Bulk Upload {title}</h3>
              </div>
              <button onClick={() => setIsBulkOpen(false)} className="p-2 hover:bg-surface-high rounded-full transition-colors">
                <X className="w-6 h-6" />
              </button>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div 
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                className="border-2 border-dashed border-surface-high rounded-xl p-6 text-center space-y-3 hover:border-primary/50 transition-colors group cursor-pointer"
                onClick={() => document.getElementById('file-upload')?.click()}
              >
                <div className="w-10 h-10 bg-surface-high rounded-full flex items-center justify-center mx-auto group-hover:bg-primary/10 transition-colors">
                  <Upload className="w-5 h-5 text-on-surface-variant group-hover:text-primary" />
                </div>
                <div>
                  <p className="text-xs font-black uppercase tracking-wider">Drag & Drop CSV or Excel</p>
                  <p className="text-[10px] text-on-surface-variant">.csv, .xlsx, .xls supported</p>
                </div>
                <input 
                  type="file" 
                  accept=".csv,.xlsx,.xls" 
                  onChange={handleFileChange}
                  className="hidden" 
                  id="file-upload"
                />
              </div>

              <div 
                onClick={downloadTemplate}
                className="border-2 border-surface-high rounded-xl p-6 text-center space-y-3 hover:bg-surface-high transition-colors cursor-pointer group"
              >
                <div className="w-10 h-10 bg-surface-high rounded-full flex items-center justify-center mx-auto group-hover:bg-primary/10 transition-colors">
                  <FileText className="w-5 h-5 text-on-surface-variant group-hover:text-primary" />
                </div>
                <div>
                  <p className="text-xs font-black uppercase tracking-wider">Download Template</p>
                  <p className="text-[10px] text-on-surface-variant">Get a correctly formatted CSV</p>
                </div>
              </div>
            </div>

            <div className="space-body space-y-2">
              <div className="flex justify-between items-center">
                <label className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Data Preview / Manual Paste</label>
                <button 
                  onClick={() => setBulkText('')}
                  className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-primary hover:underline"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear
                </button>
              </div>
              <textarea 
                className="w-full h-40 bg-background border border-surface-high rounded-lg p-4 text-sm font-mono focus:border-primary outline-none transition-colors"
                placeholder={`Paste your CSV data here or upload an Excel file...\nExample:\n${fields.map(f => f.label).join(',')}\n${fields.map(f => f.options ? f.options[0] : 'Data').join(',')}`}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 bg-primary/10 border border-primary/20 rounded-lg text-primary text-xs font-bold animate-in fade-in slide-in-from-top-2">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> 
                <span>{error}</span>
              </div>
            )}
            
            <div className="flex justify-end gap-3 pt-2">
              <button 
                onClick={() => setIsBulkOpen(false)} 
                className="px-4 py-2 text-xs font-bold uppercase text-on-surface-variant hover:text-on-surface transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={handleBulkUpload}
                disabled={loading || !bulkText.trim()}
                className="px-8 py-2 bg-primary text-white rounded-md text-xs font-bold uppercase disabled:opacity-50 shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all"
              >
                {loading ? 'Processing...' : 'Process & Upload'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ManualEntryModal 
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        onSubmit={onManualAdd}
        fields={fields}
        title={title}
      />
    </div>
  );
}
