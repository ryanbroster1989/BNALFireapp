import React, { useState, useEffect } from 'react';
import { X, AlertCircle } from 'lucide-react';

interface ManualEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (item: any) => Promise<void>;
  fields: { key: string; label: string; type: string; options?: string[]; optional?: boolean }[];
  title: string;
  initialData?: any;
  loading?: boolean;
}

export default function ManualEntryModal({ 
  isOpen, 
  onClose, 
  onSubmit, 
  fields, 
  title, 
  initialData,
  loading: externalLoading 
}: ManualEntryModalProps) {
  const [item, setItem] = useState<any>(initialData || {});
  const [error, setError] = useState<string | null>(null);
  const [internalLoading, setInternalLoading] = useState(false);

  useEffect(() => {
    if (initialData) {
      setItem(initialData);
    } else {
      setItem({});
    }
  }, [initialData, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInternalLoading(true);
    setError(null);
    try {
      await onSubmit(item);
      onClose();
    } catch (err) {
      console.error('Save error:', err);
      let message = 'Failed to save item.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          if (parsed.error) message = `Error: ${parsed.error}`;
        } catch {
          message = err.message;
        }
      }
      setError(message);
    } finally {
      setInternalLoading(false);
    }
  };

  if (!isOpen) return null;

  const isLoading = externalLoading || internalLoading;

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4 overflow-y-auto">
      <form onSubmit={handleSubmit} className="card w-full max-w-md p-4 md:p-6 rounded-xl space-y-4 my-auto max-h-[90vh] flex flex-col">
        <div className="flex justify-between items-center flex-shrink-0">
          <h3 className="text-lg font-black uppercase tracking-tight">
            {initialData ? 'Edit' : 'Add New'} {title}
          </h3>
          <button type="button" onClick={onClose} className="p-1 hover:bg-surface-high rounded-full transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto flex-1 pr-1 custom-scrollbar">
          {fields.map((field) => (
            <div key={field.key} className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">{field.label}</label>
              {field.type === 'select' ? (
                <select 
                  required={!field.optional}
                  className="w-full bg-background border border-surface-high rounded-lg p-3 text-sm focus:border-primary outline-none appearance-none"
                  value={item[field.key] || ''}
                  onChange={(e) => setItem({ ...item, [field.key]: e.target.value })}
                >
                  <option value="">Select {field.label}</option>
                  {field.options?.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              ) : field.type === 'textarea' ? (
                <textarea 
                  required={!field.optional}
                  className="w-full bg-background border border-surface-high rounded-lg p-3 text-sm focus:border-primary outline-none min-h-[120px]"
                  value={item[field.key] || ''}
                  onChange={(e) => setItem({ ...item, [field.key]: e.target.value })}
                />
              ) : field.type === 'checkbox' ? (
                <div className="flex items-center gap-3 p-3 bg-background border border-surface-high rounded-lg">
                  <input 
                    type="checkbox"
                    id={field.key}
                    className="w-5 h-5 accent-primary cursor-pointer"
                    checked={item[field.key] || false}
                    onChange={(e) => setItem({ ...item, [field.key]: e.target.checked })}
                  />
                  <label htmlFor={field.key} className="text-sm font-bold cursor-pointer">{field.label}</label>
                </div>
              ) : (
                <input 
                  required={!field.optional}
                  type={field.type}
                  className="w-full bg-background border border-surface-high rounded-lg p-3 text-sm focus:border-primary outline-none"
                  value={item[field.key] || ''}
                  onChange={(e) => setItem({ ...item, [field.key]: e.target.value })}
                />
              )}
            </div>
          ))}
        </div>
        <div className="flex-shrink-0 pt-4 border-t border-surface-high">
          {error && <div className="flex items-center gap-2 text-primary text-xs font-bold mb-4"><AlertCircle className="w-4 h-4" /> {error}</div>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-black uppercase tracking-widest text-on-surface-variant hover:text-on-surface transition-colors">Cancel</button>
            <button 
              type="submit"
              disabled={isLoading}
              className="px-6 py-3 bg-primary text-white rounded-xl text-xs font-black uppercase tracking-widest disabled:opacity-50 shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all"
            >
              {isLoading ? 'Saving...' : 'Save Item'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
