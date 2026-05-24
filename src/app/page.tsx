'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Settings,
  Download,
  Terminal as TerminalIcon,
  Search,
  Sparkles,
  ExternalLink,
  Copy,
  Check,
  Brain,
  AlertCircle,
  HelpCircle,
  Database,
  ArrowUpDown,
  FileSpreadsheet,
} from 'lucide-react';
import { Prospect, AgentStep, AgentStepType } from '@/types';

const QUICK_START_CHIPS = [
  'Webflow agencies, US, 5-50 staff',
  'B2B SaaS founders, seed-stage, EU',
  'AI tech startup CTOs, Series A, global',
];

export default function Home() {
  const [icp, setIcp] = useState('');
  const [maxLeads, setMaxLeads] = useState(10);
  const [isRunning, setIsRunning] = useState(false);
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [currentStepType, setCurrentStepType] = useState<AgentStepType | 'idle'>('idle');
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  
  // Sort State
  const [sortField, setSortField] = useState<'fitScore' | 'name' | 'company'>('fitScore');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Copy Feedback
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Settings Modal State
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [apiKeys, setApiKeys] = useState({
    featherlessApiKey: '',
    featherlessBaseUrl: 'https://api.featherless.ai/v1',
    featherlessModel: 'moonshotai/Kimi-K2-Instruct',
    apolloApiKey: '',
  });

  const terminalEndRef = useRef<HTMLDivElement>(null);

  // Load API Keys from LocalStorage on mount
  useEffect(() => {
    const savedKeys = localStorage.getItem('prospector_api_keys');
    if (savedKeys) {
      try {
        setApiKeys(JSON.parse(savedKeys));
      } catch (e) {
        console.error('Failed to load API keys', e);
      }
    }
  }, []);

  // Scroll to bottom of terminal when logs update
  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [steps]);

  // Save API Keys to LocalStorage
  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem('prospector_api_keys', JSON.stringify(apiKeys));
    setShowSettingsModal(false);
  };

  const handleCopyOpener = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const triggerRun = async () => {
    if (!icp.trim()) return;

    // Reset State
    setIsRunning(true);
    setProspects([]);
    setSteps([]);
    setRunId(null);
    setError(null);
    setProgress({ current: 0, total: 0 });
    setCurrentStepType('thinking');

    try {
      const response = await fetch('/api/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          icp,
          maxLeads,
          apiKeys,
        }),
      });

      if (!response.ok) {
        throw new Error(`Failed to establish streaming: ${response.statusText}`);
      }

      if (!response.body) {
        throw new Error('ReadableStream not supported by response');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const part of parts) {
          if (!part.trim()) continue;

          // SSE format: event: <type>\ndata: <json>
          const eventMatch = part.match(/^event:\s*(.+)$/m);
          const dataMatch = part.match(/^data:\s*(.+)$/m);

          if (eventMatch && dataMatch) {
            const eventType = eventMatch[1].trim() as AgentStepType | 'scoring_update';
            const eventData = JSON.parse(dataMatch[1].trim());

            if (eventType === 'scoring_update') {
              const { index, total, prospect } = eventData;
              setProgress({ current: index, total });
              setProspects((prev) => {
                const filtered = prev.filter((p) => p.id !== prospect.id);
                const updated = [...filtered, prospect];
                // Sort by fit score descending during stream
                return updated.sort((a, b) => b.fitScore - a.fitScore);
              });
            } else {
              const step = eventData as AgentStep;
              setSteps((prev) => [...prev, step]);
              setCurrentStepType(eventType);

              if (eventType === 'done') {
                setIsRunning(false);
                setRunId(eventData.metadata?.runId || null);
                if (eventData.metadata?.prospects) {
                  setProspects(eventData.metadata.prospects);
                }
              }

              if (eventType === 'error') {
                setIsRunning(false);
                setError(step.message);
              }
            }
          }
        }
      }
    } catch (err: any) {
      console.error('SSE Stream Error:', err);
      setError(err.message || 'A network error occurred while running the agent.');
      setIsRunning(false);
      setCurrentStepType('error');
      setSteps((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          type: 'error',
          message: err.message || 'Stream connection failed.',
          timestamp: new Date().toISOString(),
        },
      ]);
    }
  };

  const handleSort = (field: 'fitScore' | 'name' | 'company') => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  const sortedProspects = [...prospects].sort((a, b) => {
    let factor = sortOrder === 'asc' ? 1 : -1;
    if (sortField === 'fitScore') {
      return (a.fitScore - b.fitScore) * factor;
    }
    if (sortField === 'name') {
      return a.name.localeCompare(b.name) * factor;
    }
    if (sortField === 'company') {
      return a.company.localeCompare(b.company) * factor;
    }
    return 0;
  });

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
    if (score >= 50) return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
    return 'text-rose-400 bg-rose-500/10 border-rose-500/20';
  };

  return (
    <div className="min-h-screen bg-[#070a13] text-slate-100 flex flex-col selection:bg-[#ff5a3c]/30 selection:text-white">
      {/* Background Decorative Gradients */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-[#ff5a3c]/10 rounded-full blur-[120px] pointer-events-none -z-10" />
      <div className="absolute top-1/3 right-1/4 w-[400px] h-[400px] bg-blue-600/5 rounded-full blur-[100px] pointer-events-none -z-10" />

      {/* Header */}
      <header className="border-b border-slate-800/80 bg-slate-950/40 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#ff5a3c] to-amber-500 flex items-center justify-center shadow-lg shadow-[#ff5a3c]/20">
              <Brain className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-mono text-xs font-semibold tracking-widest text-[#ff5a3c] uppercase block">SDR Agent</span>
              <h1 className="text-xl font-bold tracking-tight text-white -mt-0.5">Prospector</h1>
            </div>
          </div>
          
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowSettingsModal(true)}
              className="p-2.5 rounded-xl border border-slate-800 bg-slate-900/60 hover:bg-slate-800/80 hover:text-white transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#ff5a3c]/50 text-slate-400 flex items-center gap-2"
              title="Configure API Keys"
            >
              <Settings className="w-5 h-5 animate-spin-hover" />
              <span className="text-sm font-medium hidden sm:inline">Settings</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Grid Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col gap-8">
        
        {/* Row 1: Hero & ICP inputs */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Left Column: Title & Input (7 cols) */}
          <div className="lg:col-span-7 flex flex-col gap-6">
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold tracking-wider uppercase text-[#ff5a3c] bg-[#ff5a3c]/10 border border-[#ff5a3c]/20 mb-3">
                <Sparkles className="w-3.5 h-3.5" /> Autonomous SDR Agent
              </div>
              <h2 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
                Describe your customer.
              </h2>
              <p className="text-lg text-slate-400 mt-2 font-light">
                Describe your target profile; our agent searches Apollo, analyzes company fit, and drafts personalized openers live.
              </p>
            </div>

            {/* ICP Textarea Panel */}
            <div className="glass-panel rounded-2xl p-6 relative overflow-hidden shadow-2xl">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-[#ff5a3c] via-orange-500 to-amber-500" />
              
              <div className="flex flex-col gap-4">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 block font-mono">
                  Target Customer ICP Description
                </label>
                <textarea
                  value={icp}
                  onChange={(e) => setIcp(e.target.value)}
                  disabled={isRunning}
                  placeholder="e.g. Webflow development agencies located in the United States, with 5 to 50 employees, specializing in marketing websites..."
                  className="w-full h-32 bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-3 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#ff5a3c]/50 focus:border-[#ff5a3c] transition-all duration-200 resize-none"
                />

                {/* Quick Start Chips */}
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <span className="text-xs font-mono text-slate-500 mr-1 flex items-center gap-1">
                    Suggestions:
                  </span>
                  {QUICK_START_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={isRunning}
                      onClick={() => setIcp(chip)}
                      className="text-xs px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900/40 hover:bg-[#ff5a3c]/10 hover:text-white hover:border-[#ff5a3c]/30 transition-all duration-150 cursor-pointer disabled:opacity-50"
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                {/* Lead Count Control & Run Button */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-800/80 pt-5 mt-2">
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium text-slate-400 font-mono">Leads Cap:</span>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={maxLeads}
                      onChange={(e) => setMaxLeads(parseInt(e.target.value) || 10)}
                      disabled={isRunning}
                      className="w-16 bg-slate-950/60 border border-slate-800 rounded-lg px-2.5 py-1.5 text-center font-mono focus:outline-none focus:ring-1 focus:ring-[#ff5a3c] text-white disabled:opacity-50"
                    />
                    <span className="text-xs text-slate-500">(max 15 for demo protection)</span>
                  </div>

                  <button
                    onClick={triggerRun}
                    disabled={isRunning || !icp.trim()}
                    className={`w-full sm:w-auto px-6 py-3 rounded-xl font-bold flex items-center justify-center gap-2.5 transition-all duration-300 shadow-lg ${
                      isRunning || !icp.trim()
                        ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/50'
                        : 'bg-gradient-to-r from-[#ff5a3c] to-amber-500 text-white hover:opacity-95 hover:scale-[1.02] shadow-[#ff5a3c]/20 hover:shadow-[#ff5a3c]/30 cursor-pointer'
                    }`}
                  >
                    {isRunning ? (
                      <>
                        <div className="w-4.5 h-4.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Running Agent...
                      </>
                    ) : (
                      <>
                        <Play className="w-4.5 h-4.5 fill-current" />
                        Build Scored List
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Live Agent step reveal (5 cols) */}
          <div className="lg:col-span-5 flex flex-col gap-4 h-full">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 font-mono flex items-center gap-2">
                <TerminalIcon className="w-4.5 h-4.5 text-[#ff5a3c]" /> SDR Agent Console
              </h3>
              
              {/* Status Badge */}
              <div className="flex items-center gap-2">
                {currentStepType === 'idle' && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 font-mono">
                    <span className="w-2 h-2 rounded-full bg-slate-500" /> IDLE
                  </span>
                )}
                {currentStepType === 'thinking' && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 font-mono animate-pulse-glow">
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" /> THINKING
                  </span>
                )}
                {currentStepType === 'searching' && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 font-mono animate-pulse-glow">
                    <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping" /> SEARCHING
                  </span>
                )}
                {currentStepType === 'scoring' && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#ff5a3c] font-mono animate-pulse-glow">
                    <span className="w-2 h-2 rounded-full bg-[#ff5a3c] animate-ping" /> SCORING
                  </span>
                )}
                {currentStepType === 'done' && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 font-mono">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" /> DONE
                  </span>
                )}
                {currentStepType === 'error' && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-500 font-mono">
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" /> ERROR
                  </span>
                )}
              </div>
            </div>

            {/* Terminal Feed Log */}
            <div className="glass-panel rounded-2xl p-4 flex-1 h-[276px] flex flex-col bg-slate-950/80 border border-slate-900 overflow-hidden font-mono text-sm leading-relaxed shadow-inner">
              <div className="flex items-center gap-2 border-b border-slate-900 pb-3 mb-3">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500/70" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500/70" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/70" />
                <span className="text-xs text-slate-500 font-mono ml-2">agent-session@prospector.local</span>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-2.5 select-text">
                {steps.length === 0 ? (
                  <div className="text-slate-600 italic py-8 text-center flex flex-col items-center justify-center gap-2">
                    <Brain className="w-8 h-8 opacity-25" />
                    Agent is sleeping. Describe your customer above and press Build.
                  </div>
                ) : (
                  steps.map((step) => (
                    <div key={step.id} className="flex gap-2">
                      <span className="text-slate-500 text-xs shrink-0 select-none">
                        [{new Date(step.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}]
                      </span>
                      <div>
                        {step.type === 'thinking' && <span className="text-amber-400">🧠 [Kimi K2.6] {step.message}</span>}
                        {step.type === 'searching' && <span className="text-cyan-400">🔍 [Apollo] {step.message}</span>}
                        {step.type === 'scoring' && <span className="text-[#ff5a3c]">⚡ [Score Engine] {step.message}</span>}
                        {step.type === 'done' && <span className="text-emerald-400">✅ [Complete] {step.message}</span>}
                        {step.type === 'error' && <span className="text-rose-500 font-semibold">🚨 [Error] {step.message}</span>}
                        
                        {/* Display Search Parameters Meta if present */}
                        {step.type === 'thinking' && step.metadata && (
                          <pre className="text-xs text-slate-400 bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/80 mt-2 select-text overflow-x-auto whitespace-pre-wrap max-w-full">
                            {JSON.stringify(step.metadata, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  ))
                )}
                <div ref={terminalEndRef} />
              </div>

              {/* Sequential Analysis Progress bar */}
              {currentStepType === 'scoring' && progress.total > 0 && (
                <div className="border-t border-slate-900 pt-3 mt-3">
                  <div className="flex justify-between items-center text-xs text-slate-400 mb-1.5">
                    <span>Scoring Progress</span>
                    <span className="font-bold text-[#ff5a3c]">{progress.current} / {progress.total} analyzed</span>
                  </div>
                  <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden border border-slate-850">
                    <div
                      className="bg-gradient-to-r from-[#ff5a3c] to-amber-500 h-full rounded-full transition-all duration-300 shadow-glow"
                      style={{ width: `${(progress.current / progress.total) * 100}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Row 2: Leads Output Dashboard Table */}
        <section className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                Scored Prospect Pipeline
              </h3>
              <p className="text-sm text-slate-400">
                Live enriched contacts scored based on ideal client criteria. Click any outreach opener to copy.
              </p>
            </div>

            {/* Export & Download Options */}
            {prospects.length > 0 && (
              <a
                href={`/api/export?runId=${runId}`}
                download
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-850 hover:border-[#ff5a3c]/30 hover:text-white transition-all duration-200 text-sm font-semibold shadow-lg text-slate-300"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                Download CSV
              </a>
            )}
          </div>

          {/* Table Container */}
          <div className="glass-panel rounded-2xl overflow-hidden shadow-2xl border border-slate-800/80">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-950/60 border-b border-slate-800/80 text-xs font-mono uppercase tracking-wider text-slate-400 font-semibold select-none">
                    <th className="py-4 px-6">
                      <button onClick={() => handleSort('name')} className="flex items-center gap-1.5 hover:text-white transition-colors duration-150">
                        Contact Info <ArrowUpDown className="w-3.5 h-3.5" />
                      </button>
                    </th>
                    <th className="py-4 px-6">
                      <button onClick={() => handleSort('company')} className="flex items-center gap-1.5 hover:text-white transition-colors duration-150">
                        Company <ArrowUpDown className="w-3.5 h-3.5" />
                      </button>
                    </th>
                    <th className="py-4 px-6">Email & Social</th>
                    <th className="py-4 px-6 text-center">
                      <button onClick={() => handleSort('fitScore')} className="flex items-center gap-1.5 mx-auto hover:text-white transition-colors duration-150">
                        Fit Score <ArrowUpDown className="w-3.5 h-3.5" />
                      </button>
                    </th>
                    <th className="py-4 px-6 w-96">Reasoning & Suggested Opener</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {sortedProspects.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-16 text-center text-slate-500 italic">
                        {isRunning ? (
                          <div className="flex flex-col items-center justify-center gap-3">
                            <div className="w-8 h-8 border-3 border-[#ff5a3c]/30 border-t-[#ff5a3c] rounded-full animate-spin" />
                            <span>Prospects are populating live. Please wait...</span>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-2">
                            <Database className="w-10 h-10 opacity-20" />
                            <span>No prospect data available. Run the agent above to fetch leads.</span>
                          </div>
                        )}
                      </td>
                    </tr>
                  ) : (
                    sortedProspects.map((prospect) => (
                      <tr key={prospect.id} className="hover:bg-slate-900/35 transition-colors duration-150">
                        
                        {/* Name & Title */}
                        <td className="py-5 px-6">
                          <div className="font-semibold text-white text-base">{prospect.name}</div>
                          <div className="text-xs text-slate-400 font-mono mt-0.5">{prospect.title}</div>
                        </td>

                        {/* Company & Website */}
                        <td className="py-5 px-6">
                          <div className="font-semibold text-slate-100">{prospect.company}</div>
                          {prospect.website && (
                            <a
                              href={prospect.website.startsWith('http') ? prospect.website : `https://${prospect.website}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-[#ff5a3c] hover:underline font-mono inline-flex items-center gap-1 mt-0.5"
                            >
                              {prospect.website.replace(/^https?:\/\/(www\.)?/, '')}
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          )}
                        </td>

                        {/* Email & LinkedIn */}
                        <td className="py-5 px-6">
                          <div className="flex flex-col gap-1.5">
                            {prospect.email ? (
                              <span className="text-sm font-mono text-slate-300 break-all select-all hover:text-white transition-all">
                                {prospect.email}
                              </span>
                            ) : (
                              <span className="text-xs font-mono text-slate-500 italic">No email found</span>
                            )}
                            <div className="flex gap-2">
                              {prospect.linkedinUrl ? (
                                <a
                                  href={prospect.linkedinUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-xs px-2.5 py-0.5 rounded bg-slate-950 border border-slate-800 hover:border-blue-500/50 hover:bg-slate-900 text-slate-400 hover:text-blue-400 font-mono flex items-center gap-1 w-max transition-all"
                                >
                                  LinkedIn
                                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                </a>
                              ) : null}
                              <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono select-none block w-max">
                                API Match
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Fit Score Badge */}
                        <td className="py-5 px-6">
                          <div className="flex flex-col items-center justify-center gap-1.5">
                            <span className={`px-3 py-1 rounded-full text-sm font-bold border font-mono tracking-wide ${getScoreColor(prospect.fitScore)}`}>
                              {prospect.fitScore}%
                            </span>
                            {/* Visual pill bar */}
                            <div className="w-16 bg-slate-900 h-1.5 rounded-full overflow-hidden border border-slate-850">
                              <div
                                className={`h-full rounded-full ${
                                  prospect.fitScore >= 80 ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : prospect.fitScore >= 50 ? 'bg-amber-400' : 'bg-rose-400'
                                }`}
                                style={{ width: `${prospect.fitScore}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        {/* Reasoning & Opener */}
                        <td className="py-5 px-6">
                          <div className="text-sm text-slate-300 font-light border-l-2 border-[#ff5a3c]/30 pl-3 leading-relaxed mb-3 italic">
                            "{prospect.explanation}"
                          </div>
                          
                          {/* Suggested Opener Box */}
                          <div className="relative group bg-slate-950/60 hover:bg-slate-950/90 border border-slate-850 hover:border-slate-800 rounded-xl p-3 text-xs leading-relaxed text-slate-400 font-mono select-text transition-all duration-200">
                            <div className="text-[10px] uppercase font-bold text-slate-500 font-mono mb-1.5 flex items-center justify-between select-none">
                              Suggested Opener
                              <button
                                onClick={() => handleCopyOpener(prospect.id, prospect.suggestedOpener)}
                                className="p-1 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition-all"
                                title="Copy Opener"
                              >
                                {copiedId === prospect.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                            <span className="text-slate-300">{prospect.suggestedOpener}</span>
                          </div>
                        </td>

                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>

      {/* CTA Briefing Section Footer */}
      <footer className="border-t border-slate-800/80 bg-slate-950/50 mt-16 py-12">
        <div className="max-w-4xl mx-auto px-4 text-center flex flex-col items-center gap-6">
          <span className="font-mono text-xs font-bold text-[#ff5a3c] tracking-widest uppercase">Custom Integrations</span>
          <h2 className="text-3xl font-extrabold text-white tracking-tight">
            Want this SDR Agent pointed at your exact ICP?
          </h2>
          <p className="text-slate-400 leading-relaxed max-w-xl font-light">
            We build bespoke AI research and pipeline agents integrated directly into your Hubspot, Salesforce, or outreach tools. Let's discuss your targets.
          </p>
          <a
            href="https://anilpervaiz.com/contact"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl font-bold bg-white text-slate-950 hover:bg-slate-100 hover:scale-[1.02] shadow-xl hover:shadow-white/10 transition-all duration-200 cursor-pointer"
          >
            Brief Me On Your ICP
            <ExternalLink className="w-4.5 h-4.5" />
          </a>
          <div className="text-slate-600 text-xs font-mono mt-8">
            © {new Date().getFullYear()} Prospector Demo. All rights reserved.
          </div>
        </div>
      </footer>

      {/* Settings Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-slate-950/80 backdrop-blur-sm transition-opacity duration-300">
          <div className="glass-panel w-full max-w-lg rounded-2xl overflow-hidden border border-slate-800 shadow-2xl relative animate-pulse-glow-once">
            {/* Header decoration line */}
            <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-[#ff5a3c] to-amber-500" />
            
            <div className="p-6">
              <h3 className="text-xl font-bold text-white flex items-center gap-2.5">
                <Settings className="w-5 h-5 text-[#ff5a3c]" /> API Configurations
              </h3>
              <p className="text-xs text-slate-400 mt-1 font-mono">
                API overrides will be persisted locally to your browser's localStorage.
              </p>

              <form onSubmit={handleSaveSettings} className="flex flex-col gap-4 mt-6">
                
                {/* Featherless API Key */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold tracking-wider uppercase text-slate-400 font-mono flex items-center gap-1.5">
                    Featherless API Key <span className="text-[#ff5a3c]">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    value={apiKeys.featherlessApiKey}
                    onChange={(e) => setApiKeys({ ...apiKeys, featherlessApiKey: e.target.value })}
                    placeholder="Enter your Featherless.ai key..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-[#ff5a3c]"
                  />
                </div>

                {/* Apollo.io API Key */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold tracking-wider uppercase text-slate-400 font-mono flex items-center gap-1.5">
                    Apollo.io API Key <span className="text-[#ff5a3c]">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    value={apiKeys.apolloApiKey}
                    onChange={(e) => setApiKeys({ ...apiKeys, apolloApiKey: e.target.value })}
                    placeholder="Enter your Apollo API key..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-[#ff5a3c]"
                  />
                </div>

                {/* Featherless Base URL */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold tracking-wider uppercase text-slate-400 font-mono">
                    Featherless Base URL
                  </label>
                  <input
                    type="text"
                    value={apiKeys.featherlessBaseUrl}
                    onChange={(e) => setApiKeys({ ...apiKeys, featherlessBaseUrl: e.target.value })}
                    placeholder="https://api.featherless.ai/v1"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-100 font-mono placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-[#ff5a3c]"
                  />
                </div>

                {/* Featherless Model */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold tracking-wider uppercase text-slate-400 font-mono">
                    Featherless Model (Kimi K2.6)
                  </label>
                  <input
                    type="text"
                    value={apiKeys.featherlessModel}
                    onChange={(e) => setApiKeys({ ...apiKeys, featherlessModel: e.target.value })}
                    placeholder="moonshotai/Kimi-K2-Instruct"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-100 font-mono placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-[#ff5a3c]"
                  />
                </div>

                {/* Form Buttons */}
                <div className="flex items-center justify-end gap-3 border-t border-slate-800/80 pt-5 mt-4">
                  <button
                    type="button"
                    onClick={() => setShowSettingsModal(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-white transition-all text-sm font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#ff5a3c] to-amber-500 text-white font-semibold hover:opacity-90 shadow-lg shadow-[#ff5a3c]/15 transition-all text-sm cursor-pointer"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
