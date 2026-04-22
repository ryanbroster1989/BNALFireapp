import React, { useState, useRef } from 'react';
import { Palette, X, Upload, Image as ImageIcon, Check } from 'lucide-react';

export default function ThemeSettings() {
  const [isOpen, setIsOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const extractColors = (imgElement: HTMLImageElement) => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = imgElement.width;
    canvas.height = imgElement.height;
    ctx.drawImage(imgElement, 0, 0);

    // Get a few sample points to find a good primary and background
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    
    // Simple color extraction: find the most frequent color or just pick a few samples
    // For a "Fire Command" theme, we want a dark background and a vibrant primary
    
    // Let's just pick the dominant color for primary and a darker version for background
    const colors: {r: number, g: number, b: number}[] = [];
    for (let i = 0; i < imageData.length; i += 400) { // Sample every 100 pixels
      colors.push({ r: imageData[i], g: imageData[i+1], b: imageData[i+2] });
    }

    // Find "vibrant" color for primary (high saturation/brightness)
    const vibrant = colors.sort((a, b) => {
      const satA = Math.max(a.r, a.g, a.b) - Math.min(a.r, a.g, a.b);
      const satB = Math.max(b.r, b.g, b.b) - Math.min(b.r, b.g, b.b);
      return satB - satA;
    })[0];

    // Find "dark" color for background
    const dark = colors.sort((a, b) => (a.r + a.g + a.b) - (b.r + b.g + b.b))[0];

    const toHex = (c: {r: number, g: number, b: number}) => 
      `#${((1 << 24) + (c.r << 16) + (c.g << 8) + c.b).toString(16).slice(1)}`;

    const primaryHex = toHex(vibrant);
    // Ensure background is dark enough
    const bgHex = toHex({
      r: Math.min(dark.r, 20),
      g: Math.min(dark.g, 25),
      b: Math.min(dark.b, 40)
    });

    // Update CSS variables
    const root = document.documentElement;
    root.style.setProperty('--primary', primaryHex);
    root.style.setProperty('--background', bgHex);
    root.style.setProperty('--surface', toHex({
      r: Math.min(dark.r + 15, 35),
      g: Math.min(dark.g + 15, 40),
      b: Math.min(dark.b + 20, 55)
    }));
    root.style.setProperty('--surface-high', toHex({
      r: Math.min(dark.r + 25, 50),
      g: Math.min(dark.g + 25, 55),
      b: Math.min(dark.b + 35, 75)
    }));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const url = event.target?.result as string;
        setPreviewUrl(url);
        const img = new Image();
        img.onload = () => extractColors(img);
        img.src = url;
      };
      reader.readAsDataURL(file);
    }
  };

  const resetTheme = () => {
    const root = document.documentElement;
    root.style.removeProperty('--primary');
    root.style.removeProperty('--background');
    root.style.removeProperty('--surface');
    root.style.removeProperty('--surface-high');
    setPreviewUrl(null);
  };

  return (
    <>
      <button 
        onClick={() => setIsOpen(true)}
        className="p-2 hover:bg-surface-high rounded-md transition-colors text-on-surface-variant hover:text-on-surface flex items-center gap-2"
        title="Theme Settings"
      >
        <Palette className="w-5 h-5" />
        <span className="hidden lg:inline text-xs font-bold uppercase tracking-wider">Theme</span>
      </button>

      {isOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="card w-full max-w-md p-6 rounded-xl space-y-6">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-3">
                <Palette className="w-6 h-6 text-primary" />
                <h3 className="text-xl font-black uppercase tracking-tight">Visual Identity</h3>
              </div>
              <button onClick={() => setIsOpen(false)} className="p-2 hover:bg-surface-high rounded-full transition-colors">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-4">
              <p className="text-xs text-on-surface-variant leading-relaxed">
                Upload a station photo, logo, or reference image to automatically generate a custom command center theme.
              </p>

              <div 
                onClick={() => fileInputRef.current?.click()}
                className="aspect-video rounded-xl border-2 border-dashed border-surface-high flex flex-col items-center justify-center cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-all overflow-hidden relative group"
              >
                {previewUrl ? (
                  <>
                    <img src={previewUrl} alt="Theme source" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Upload className="w-8 h-8 text-white" />
                    </div>
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-12 h-12 text-on-surface-variant mb-2" />
                    <span className="text-xs font-black uppercase tracking-widest text-on-surface-variant">Select Image</span>
                  </>
                )}
              </div>

              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileChange} 
                className="hidden" 
                accept="image/*" 
              />

              <div className="grid grid-cols-2 gap-3">
                <button 
                  onClick={resetTheme}
                  className="px-4 py-3 bg-surface-high rounded-lg text-xs font-black uppercase tracking-widest hover:bg-surface transition-colors"
                >
                  Reset Defaults
                </button>
                <button 
                  onClick={() => setIsOpen(false)}
                  className="px-4 py-3 bg-primary text-white rounded-lg text-xs font-black uppercase tracking-widest hover:bg-primary/90 transition-colors shadow-lg shadow-primary/20 flex items-center justify-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  Apply Theme
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-surface-high">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Active Palette</span>
                <div className="flex gap-2">
                  <div className="w-4 h-4 rounded-full bg-primary border border-white/10" />
                  <div className="w-4 h-4 rounded-full bg-background border border-white/10" />
                  <div className="w-4 h-4 rounded-full bg-surface border border-white/10" />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
