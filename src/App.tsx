/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Upload, Image as ImageIcon, Copy, Check, AlertCircle, Loader2, X, Play, Tag, Type, Download, ListTodo, Clock, RotateCw, Trash2 } from 'lucide-react';
import { generateStockMetadata } from './lib/gemini';
import { saveHistoryItem, getAllHistory, deleteHistoryItem, clearAllHistory } from './lib/db';

const PLATFORMS = ['Adobe Stock', 'Shutterstock', 'Getty Images', 'Pond5', '123RF'];

type ProcessStatus = 'idle' | 'generating' | 'success' | 'error';

interface StockImage {
  id: string;
  file: File;
  previewUrl: string;
  status: ProcessStatus;
  title: string;
  keywords: string;
  platform?: string;
  error?: string;
  copiedTitle?: boolean;
  copiedKeywords?: boolean;
}

export default function App() {
  const [images, setImages] = useState<StockImage[]>([]);
  const [isProcessingAll, setIsProcessingAll] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState(PLATFORMS[0]);
  const [activeTab, setActiveTab] = useState<'queue' | 'history'>('queue');
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getAllHistory().then(items => {
      if (items.length > 0) {
        const historyImages: StockImage[] = items.map(item => ({
          id: item.id,
          file: item.file,
          previewUrl: URL.createObjectURL(item.file),
          status: 'success',
          title: item.title,
          keywords: item.keywords,
          platform: item.platform,
        }));
        setImages(prev => [...prev, ...historyImages]);
        setActiveTab('history');
      }
    }).catch(err => console.error('Failed to load history', err));
  }, []);

  const handleFiles = (files: FileList | File[]) => {
    setActiveTab('queue');
    const newImages: StockImage[] = Array.from(files)
      .filter(f => f.type.startsWith('image/'))
      .map(file => ({
        id: Math.random().toString(36).substring(7),
        file,
        previewUrl: URL.createObjectURL(file),
        status: 'idle',
        title: '',
        keywords: ''
      }));

    setImages(prev => [...newImages, ...prev]);
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files) {
      handleFiles(e.dataTransfer.files);
    }
  };

  const processImage = async (id: string, file: File, platform: string) => {
    setImages(prev => prev.map(img => img.id === id ? { ...img, status: 'generating', error: undefined, platform } : img));
    try {
      const data = await generateStockMetadata(file, platform);
      setImages(prev => prev.map(img => img.id === id ? { ...img, status: 'success', title: data.title, keywords: data.keywords } : img));
      
      saveHistoryItem({
        id,
        file,
        title: data.title,
        keywords: data.keywords,
        platform,
        timestamp: Date.now()
      }).catch(console.error);
    } catch (err) {
      setImages(prev => prev.map(img => img.id === id ? { ...img, status: 'error', error: err instanceof Error ? err.message : String(err) } : img));
    }
  };

  const handleBlur = (img: StockImage) => {
    if (img.status === 'success') {
      saveHistoryItem({
        id: img.id,
        file: img.file,
        title: img.title,
        keywords: img.keywords,
        platform: img.platform || 'Adobe Stock',
        timestamp: Date.now()
      }).catch(console.error);
    }
  };

  const generateAll = async () => {
    setIsProcessingAll(true);
    // Convert current state images that need processing into a snapshot
    // Note: React state updates are asynchronous, so we'll sequentially process the local snapshot
    // and let the state update functions rely on functional updates.
    
    // Process up to 2 images sequentially as a simple batch handling
    // (You can also do Promise.all chunks to speed it up if limits allow)
    const imagesToProcess = images.filter(img => img.status === 'idle' || img.status === 'error');
    
    for (const img of imagesToProcess) {
      // Small delay between calls can help with rate limiting
      await new Promise(resolve => setTimeout(resolve, 500));
      await processImage(img.id, img.file, selectedPlatform);
    }
    
    setIsProcessingAll(false);
  };

  const exportCSV = () => {
    const processed = images.filter(img => img.status === 'success');
    if (processed.length === 0) return;

    let csv = 'Filename,Title,Keywords\n';
    processed.forEach(img => {
      // Escape for CSV (double any quotes inside the fields, wrap in quotes)
      const title = `"${img.title.replace(/"/g, '""')}"`;
      const keywords = `"${img.keywords.replace(/"/g, '""')}"`;
      const filename = `"${img.file.name.replace(/"/g, '""')}"`;
      csv += `${filename},${title},${keywords}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'stock_metadata_batch.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const removeImage = (id: string) => {
    setImages(prev => {
      const img = prev.find(i => i.id === id);
      if (img && img.status === 'success') {
        deleteHistoryItem(id).catch(console.error);
      }
      return prev.filter(i => i.id !== id);
    });
  };

  const copyText = (text: string, id: string, field: 'title' | 'keywords') => {
    navigator.clipboard.writeText(text);
    setImages(prev => prev.map(img => img.id === id ? { ...img, [field === 'title' ? 'copiedTitle' : 'copiedKeywords']: true } : img));
    setTimeout(() => {
      setImages(prev => prev.map(img => img.id === id ? { ...img, [field === 'title' ? 'copiedTitle' : 'copiedKeywords']: false } : img));
    }, 2000);
  };

  const queueImages = images.filter(img => img.status !== 'success');
  const historyImages = images.filter(img => img.status === 'success');
  const displayedImages = activeTab === 'queue' ? queueImages : historyImages;

  const hasSuccessfulImages = historyImages.length > 0;
  const hasPendingImages = queueImages.length > 0;

  return (
    <div className="min-h-screen bg-bg-dark text-text-primary font-sans pb-24">
      <header className="bg-surface-dark border-b border-border-dark sticky top-0 z-10 shadow-sm">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="w-6 h-6 text-brand" />
            <h1 className="font-bold text-lg tracking-tight uppercase flex gap-1 items-center">
              STOCK<span className="text-brand">TAG</span> AI
              <span className="hidden sm:inline-block bg-brand/10 text-brand text-[10px] px-1.5 py-0.5 rounded font-bold ml-2">AI ENGINE V4.2 ACTIVE</span>
            </h1>
          </div>
          <div className="flex items-center gap-3">
            {hasSuccessfulImages && (
              <button
                onClick={exportCSV}
                className="flex items-center gap-2 bg-surface-accent border border-border-dark hover:border-brand/40 text-text-primary px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                Export CSV
              </button>
            )}
            {images.length > 0 && (
              <button
                onClick={generateAll}
                disabled={isProcessingAll || !hasPendingImages}
                className="flex items-center gap-2 bg-brand hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors"
              >
                {isProcessingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                Generate All
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 mt-8 space-y-8">

        <div className="flex flex-col gap-3">
          <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
            Target Platform Optimization
          </label>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-surface-dark border border-border-dark rounded-lg self-start">
            {PLATFORMS.map(platform => (
              <button
                key={platform}
                onClick={() => setSelectedPlatform(platform)}
                className={`px-4 py-2 text-[11px] font-bold uppercase tracking-wide rounded-md transition-all ${
                  selectedPlatform === platform 
                    ? 'bg-surface-accent text-text-primary shadow-sm border border-border-dark' 
                    : 'text-text-secondary hover:text-text-primary hover:bg-surface-accent/30 border border-transparent'
                }`}
              >
                {platform}
              </button>
            ))}
          </div>
        </div>

        <div className="flex border-b border-border-dark pt-2">
          <button
            onClick={() => setActiveTab('queue')}
            className={`flex items-center gap-2 px-6 py-3 text-sm font-semibold border-b-2 transition-colors ${activeTab === 'queue' ? 'border-brand text-brand' : 'border-transparent text-text-secondary hover:text-text-primary'}`}
          >
            <ListTodo className="w-4 h-4" />
            Processing Queue
            {queueImages.length > 0 && <span className="bg-surface-accent text-text-primary px-2 py-0.5 rounded-full text-xs">{queueImages.length}</span>}
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-2 px-6 py-3 text-sm font-semibold border-b-2 transition-colors ${activeTab === 'history' ? 'border-brand text-brand' : 'border-transparent text-text-secondary hover:text-text-primary'}`}
          >
            <Clock className="w-4 h-4" />
            History Log
            {historyImages.length > 0 && <span className="bg-surface-accent text-text-primary px-2 py-0.5 rounded-full text-xs">{historyImages.length}</span>}
          </button>
          
          {activeTab === 'history' && historyImages.length > 0 && (
            <div className="ml-auto flex items-center mb-2">
               <button 
                  onClick={() => {
                    if (confirmClear) {
                       clearAllHistory().then(() => setImages(prev => prev.filter(img => img.status !== 'success')));
                       setConfirmClear(false);
                    } else {
                       setConfirmClear(true);
                       setTimeout(() => setConfirmClear(false), 3000);
                    }
                  }}
                  className="flex items-center gap-1.5 text-xs text-red-500/70 hover:text-red-500 transition-colors bg-red-500/10 hover:bg-red-500/20 px-3 py-1.5 rounded-lg font-medium"
               >
                  <Trash2 className="w-3.5 h-3.5" />
                  {confirmClear ? "Click to confirm" : "Clear History"}
               </button>
            </div>
          )}
        </div>

        {activeTab === 'queue' && (
          <div 
            onDragOver={onDragOver}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
            className="border border-dashed border-border-dark rounded-xl bg-surface-dark p-12 text-center cursor-pointer hover:bg-surface-accent hover:border-brand/50 transition-colors group"
          >
            <input 
              type="file" 
              multiple 
              accept="image/*" 
              ref={fileInputRef} 
              onChange={(e) => {
                if (e.target.files) handleFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden" 
            />
            <div className="flex flex-col items-center gap-4">
              <div className="w-16 h-16 rounded-lg bg-surface-accent border border-border-dark flex items-center justify-center group-hover:border-brand/50 transition-colors">
                <Upload className="w-8 h-8 text-text-secondary group-hover:text-brand" />
              </div>
              <div>
                <p className="text-lg font-medium text-text-primary">Drop your photos here</p>
                <p className="text-sm text-text-secondary mt-1">or click to browse from your device</p>
              </div>
              <p className="text-xs text-text-secondary max-w-xs mx-auto">
                Optimized for Adobe Stock, Shutterstock, and Getty Images. Outputs are generated in English.
              </p>
            </div>
          </div>
        )}

        <div className="space-y-4">
          <AnimatePresence>
            {displayedImages.length === 0 && (
              <div className="text-center py-12 bg-surface-dark border border-dashed border-border-dark rounded-xl">
                <p className="text-text-secondary">
                  {activeTab === 'queue' ? "Your queue is empty. Upload some photos to begin." : "No history found. Processed images will appear here."}
                </p>
              </div>
            )}
            {displayedImages.map((img) => (
              <motion.div
                key={img.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-surface-dark rounded-xl shadow-[0_4px_24px_rgba(0,0,0,0.5)] border border-border-dark overflow-hidden flex flex-col md:flex-row"
              >
                <div className="md:w-64 h-48 md:h-auto bg-[#111] border-r border-border-dark relative shrink-0 flex items-center justify-center p-2 shadow-inner">
                  <img src={img.previewUrl} alt="Preview" className="w-full h-full object-contain rounded drop-shadow-md" />
                  <button 
                    onClick={() => removeImage(img.id)}
                    className="absolute top-2 left-2 bg-black/50 hover:bg-black/70 text-white rounded-full p-2 transition-colors focus:outline-none focus:ring-2 focus:ring-white"
                    title="Remove Image"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  
                  {img.status === 'success' && (
                    <div className="absolute top-2 right-2 flex flex-col items-end gap-2">
                      {img.platform && (
                        <div className="bg-brand/10 border border-brand/20 text-brand text-[9px] uppercase font-bold px-1.5 py-0.5 rounded shadow-sm backdrop-blur-sm">
                          {img.platform}
                        </div>
                      )}
                      <div className="bg-emerald-500 text-white p-1.5 rounded-full shadow-sm" title="Completed">
                        <Check className="w-3 h-3" />
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-6 flex-1 flex flex-col justify-center min-w-0">
                  {img.status === 'idle' && (
                    <div className="flex flex-col items-center justify-center h-full text-text-secondary gap-3 py-8">
                      <ImageIcon className="w-8 h-8 opacity-50" />
                      <p className="text-sm">Ready to analyze</p>
                      <button 
                        onClick={() => processImage(img.id, img.file, selectedPlatform)}
                        className="text-brand font-medium text-sm hover:underline"
                      >
                        Generate Metadata
                      </button>
                    </div>
                  )}

                  {img.status === 'generating' && (
                    <div className="flex flex-col items-center justify-center h-full text-brand gap-3 py-8">
                      <Loader2 className="w-8 h-8 animate-spin" />
                      <p className="text-sm font-medium animate-pulse">Analyzing image...</p>
                    </div>
                  )}

                  {img.status === 'error' && (
                    <div className="flex flex-col items-center justify-center h-full text-red-500 gap-3 py-8 text-center px-4">
                      <AlertCircle className="w-8 h-8" />
                      <div className="text-sm mx-auto">
                        <p className="font-medium text-red-500 mb-1">Failed to generate metadata</p>
                        <p className="text-red-400/80 text-xs max-w-sm mx-auto">{img.error}</p>
                      </div>
                      <button 
                        onClick={() => processImage(img.id, img.file, selectedPlatform)}
                        className="mt-2 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-500 px-3 py-1.5 rounded text-xs font-medium transition-colors"
                      >
                        Try Again
                      </button>
                    </div>
                  )}

                  {img.status === 'success' && (
                    <div className="space-y-4">
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider flex items-center gap-1.5">
                            <Type className="w-3.5 h-3.5" /> Title
                          </label>
                          <button 
                            onClick={() => copyText(img.title, img.id, 'title')}
                            className="text-xs flex items-center gap-1 hover:text-brand transition-colors text-text-secondary font-medium"
                          >
                            {img.copiedTitle ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            {img.copiedTitle ? <span className="text-emerald-500">Copied</span> : "Copy"}
                          </button>
                        </div>
                        <textarea 
                          value={img.title}
                          onChange={(e) => setImages(prev => prev.map(i => i.id === img.id ? { ...i, title: e.target.value } : i))}
                          onBlur={() => handleBlur(img)}
                          rows={2}
                          className="w-full text-sm bg-bg-dark border border-border-dark rounded-lg px-3 py-2 text-text-primary focus:outline-none focus:ring-1 focus:ring-brand focus:border-brand resize-none transition-shadow"
                        />
                        <div className="flex justify-between items-center mt-1">
                          <span className="text-[10px] text-text-secondary/70">Editable</span>
                          <span className="text-[10px] text-text-secondary/70">{img.title.length} characters</span>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider flex items-center gap-1.5">
                            <Tag className="w-3.5 h-3.5" /> Keywords
                          </label>
                          <button 
                            onClick={() => copyText(img.keywords, img.id, 'keywords')}
                            className="text-xs flex items-center gap-1 hover:text-brand transition-colors text-text-secondary font-medium"
                          >
                            {img.copiedKeywords ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            {img.copiedKeywords ? <span className="text-emerald-500">Copied</span> : "Copy"}
                          </button>
                        </div>
                        <textarea 
                          value={img.keywords}
                          onChange={(e) => setImages(prev => prev.map(i => i.id === img.id ? { ...i, keywords: e.target.value } : i))}
                          onBlur={() => handleBlur(img)}
                          rows={4}
                          className="w-full text-sm bg-bg-dark border border-border-dark rounded-lg px-3 py-2 text-text-primary focus:outline-none focus:ring-1 focus:ring-brand focus:border-brand resize-none leading-relaxed transition-shadow"
                        />
                        <div className="flex justify-between items-center mt-1">
                          <span className="text-[10px] text-text-secondary/70">Editable, comma separated</span>
                          <span className="text-[10px] text-text-secondary/70">
                            {img.keywords.split(',').filter(k => k.trim().length > 0).length} keywords
                          </span>
                        </div>
                      </div>
                      
                      <div className="flex justify-end pt-2 border-t border-border-dark mt-4">
                        <button 
                          onClick={() => {
                            setActiveTab('queue');
                            processImage(img.id, img.file, selectedPlatform);
                          }}
                          className="text-xs flex items-center gap-1.5 bg-surface-dark hover:bg-surface-accent border border-border-dark text-text-secondary hover:text-text-primary transition-colors px-3 py-1.5 rounded-lg shadow-sm"
                        >
                          <RotateCw className="w-3.5 h-3.5" /> Re-process this image
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
