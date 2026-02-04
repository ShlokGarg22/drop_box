'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { Upload, Send, FileText, User as UserIcon, LogOut, CheckCircle, AlertCircle, Loader2, Lock, UserPlus, X, Box, ArrowRight, Clock, Shield } from 'lucide-react'

// REMOVED HARDCODED USERS
// const USERS = ['Alice', 'Bob', 'Charlie', 'Dave']

type Drop = {
  id: string
  username: string
  message: string | null
  file_url: string | null // Keep for backward compat
  file_urls: string[] | null // New column
  created_at: string
}

type User = {
  username: string
}

export default function Home() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [currentUser, setCurrentUser] = useState('')
  const [view, setView] = useState<'login' | 'register'>('login')
  
  // Auth Form State
  const [usernameInput, setUsernameInput] = useState('')
  const [passwordInput, setPasswordInput] = useState('')
  const [authError, setAuthError] = useState('')
  const [isAuthLoading, setIsAuthLoading] = useState(false)

  // App State
  const [userList, setUserList] = useState<User[]>([])
  const [selectedRecipient, setSelectedRecipient] = useState<string>('')
  
  // Send State
  const [message, setMessage] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [isSending, setIsSending] = useState(false)
  const [uploadStatus, setUploadStatus] = useState<'idle' | 'success' | 'error'>('idle')
  const [statusMessage, setStatusMessage] = useState('')
  const [isDragging, setIsDragging] = useState(false) // Drag state

  // History State
  const [history, setHistory] = useState<Drop[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)

  // 1. AUTHENTICATION LOGIC
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthError('')
    setIsAuthLoading(true)

    try {
      const { data, error } = await supabase
        .from('users')
        .select('username')
        .eq('username', usernameInput)
        .eq('password', passwordInput) // Plain text password check as requested
        .single()

      if (error || !data) {
        setAuthError('Invalid username or password')
      } else {
        setIsAuthenticated(true)
        setCurrentUser(data.username)
        // Default recipient is myself initially, or empty
        setSelectedRecipient(data.username) 
      }
    } catch (err) {
      setAuthError('Login failed')
      console.error(err)
    } finally {
      setIsAuthLoading(false)
    }
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthError('')
    setIsAuthLoading(true)

    if (!usernameInput || !passwordInput) {
      setAuthError('Please fill in all fields')
      setIsAuthLoading(false)
      return
    }

    try {
      const { error } = await supabase
        .from('users')
        .insert({ username: usernameInput, password: passwordInput })

      if (error) {
        if (error.code === '23505') { // Unique violation
            setAuthError('Username already taken')
        } else {
            setAuthError(error.message)
        }
      } else {
        // Auto login after register
        setIsAuthenticated(true)
        setCurrentUser(usernameInput)
        setSelectedRecipient(usernameInput)
      }
    } catch (err: any) {
      setAuthError(err.message || 'Registration failed')
    } finally {
      setIsAuthLoading(false)
    }
  }

  const handleLogout = () => {
    setIsAuthenticated(false)
    setCurrentUser('')
    setUsernameInput('')
    setPasswordInput('')
    setHistory([])
  }

  // 2. FETCH USERS
  const fetchUsers = useCallback(async () => {
    const { data } = await supabase
      .from('users')
      .select('username')
      .order('username')
    
    if (data) {
        setUserList(data)
        // If selectedRecipient is not in list (or empty), set to first one or stay empty
        if (!selectedRecipient && data.length > 0) {
            setSelectedRecipient(data[0].username)
        }
    }
  }, [selectedRecipient])

  // 3. FETCH HISTORY (My Inbox)
  const fetchHistory = useCallback(async () => {
    if (!currentUser) return
    setLoadingHistory(true)
    
    const { data, error } = await supabase
      .from('drops')
      .select('*')
      .eq('username', currentUser) // fetch messages for ME
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error fetching history:', error)
    } else {
      setHistory(data || [])
    }
    setLoadingHistory(false)
  }, [currentUser])

  // Initial Load Actions
  useEffect(() => {
    if (isAuthenticated) {
      fetchUsers()
      fetchHistory()
    }
  }, [isAuthenticated, fetchUsers, fetchHistory])

  // 4. SEND DROP
  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!message && files.length === 0) return
    if (!selectedRecipient) {
        setStatusMessage('Please select a recipient')
        setUploadStatus('error')
        return
    }

    setIsSending(true)
    setUploadStatus('idle')
    setStatusMessage('')

    try {
      const uploadedUrls: string[] = []

      // A. Upload Files Loop
      if (files.length > 0) {
        for (const file of files) {
          const safeFileName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_')
          const uniqueFileName = `${Date.now()}_${Math.random().toString(36).substring(2)}_${safeFileName}`
          const filePath = `${currentUser || 'anon'}/${uniqueFileName}`

          const { error: uploadError } = await supabase.storage
            .from('files')
            .upload(filePath, file)

          if (uploadError) throw uploadError

          const { data: urlData } = supabase.storage
            .from('files')
            .getPublicUrl(filePath)
          
          if (urlData.publicUrl) {
            uploadedUrls.push(urlData.publicUrl)
          }
        }
      }

      // B. Insert Record (Targeting RECIPIENT)
      const { error: dbError } = await supabase
        .from('drops')
        .insert({
          username: selectedRecipient, // Send TO this user
          message: message || null,
          file_urls: uploadedUrls.length > 0 ? uploadedUrls : null, // Store ARRAY
          file_url: uploadedUrls.length > 0 ? uploadedUrls[0] : null, // Backward compatibility for single file
        })

      if (dbError) throw dbError

      // Reset Form
      setMessage('')
      setFiles([])
      setUploadStatus('success')
      setStatusMessage(`Sent to ${selectedRecipient}!`)
      
      // If sent to self, refresh history immediately
      if (selectedRecipient === currentUser) {
          fetchHistory()
      }

    } catch (error: any) {
      console.error('Error sending drop:', error)
      setUploadStatus('error')
      setStatusMessage(error.message || 'Failed to send drop')
    } finally {
      setIsSending(false)
    }
  }

  // --- DRAG AND DROP & PASTE HANDLERS ---
  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData.items
    const newFiles: File[] = []
    
    for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file') {
            const blob = items[i].getAsFile()
            if (blob) {
                newFiles.push(blob)
            }
        }
    }
    
    if (newFiles.length > 0) {
        setFiles(prev => [...prev, ...newFiles])
        setUploadStatus('idle')
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = () => {
    setIsDragging(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const droppedFiles = Array.from(e.dataTransfer.files)
        setFiles(prev => [...prev, ...droppedFiles])
        setUploadStatus('idle')
        e.dataTransfer.clearData()
    }
  }

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index))
  }

  // --- RENDERING ---

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 font-sans text-slate-900">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-8 border border-slate-100 overflow-hidden relative">
          <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-blue-500 to-indigo-600"></div>
          
          <div className="text-center mb-8 pt-4">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-blue-50 text-blue-600 mb-4">
                <Box size={32} />
            </div>
            <h1 className="text-3xl font-extrabold text-slate-800 mb-2 tracking-tight">PrivateDrop</h1>
            <p className="text-slate-500">Secure Peer-to-Peer Transfer</p>
          </div>

          <div className="flex bg-slate-100 p-1 rounded-xl mb-8">
            <button
                className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition-all ${view === 'login' ? 'bg-white shadow text-slate-900' : 'text-slate-500 hover:text-slate-700'}`}
                onClick={() => { setView('login'); setAuthError('') }}
            >
                Log In
            </button>
            <button
                className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition-all ${view === 'register' ? 'bg-white shadow text-slate-900' : 'text-slate-500 hover:text-slate-700'}`}
                onClick={() => { setView('register'); setAuthError('') }}
            >
                Sign Up
            </button>
          </div>

          <form onSubmit={view === 'login' ? handleLogin : handleRegister} className="space-y-5">
            <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5 ml-1">Username</label>
                <input
                type="text"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                className="w-full p-3.5 rounded-xl border border-slate-200 bg-slate-50 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-slate-900 font-medium"
                required
                />
            </div>
            <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5 ml-1">Password</label>
                <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-full p-3.5 rounded-xl border border-slate-200 bg-slate-50 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-slate-900 font-medium"
                required
                />
            </div>

            {authError && (
                <div className="text-red-500 text-sm flex items-center gap-2 bg-red-50 p-3 rounded-lg border border-red-100">
                    <AlertCircle size={16} /> {authError}
                </div>
            )}

            <button
              type="submit"
              disabled={isAuthLoading}
              className="w-full bg-slate-900 text-white p-4 rounded-xl font-bold hover:bg-slate-800 active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-70 shadow-lg shadow-slate-900/10"
            >
              {isAuthLoading ? <Loader2 className="animate-spin" size={20} /> : (view === 'login' ? <ArrowRight size={20} /> : <UserPlus size={20} />)}
              {view === 'login' ? 'Enter Dashboard' : 'Create Account'}
            </button>
          </form>
          
          <div className="mt-8 text-center flex items-center justify-center gap-2 text-xs text-slate-400">
            <Shield size={12} />
            <span>End-to-End Secure File Storage</span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 pb-20">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-md border-b border-slate-200 sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-600 text-white p-2 rounded-lg shadow-md shadow-indigo-200">
                <Box size={24} />
            </div>
            <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 leading-none">PrivateDrop</h1>
                <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold mt-1">Dashboard</p>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
             <div className="flex items-center gap-3 bg-slate-100 pl-3 pr-4 py-1.5 rounded-full text-sm font-semibold text-slate-700 border border-slate-200">
                 <div className="w-8 h-8 rounded-full bg-white text-indigo-600 flex items-center justify-center shadow-sm">
                    <UserIcon size={16} />
                 </div>
                 <span>{currentUser}</span>
             </div>

            <button 
                onClick={handleLogout} 
                className="w-10 h-10 flex items-center justify-center rounded-full text-slate-400 hover:text-red-500 hover:bg-red-50 transition-all" 
                title="Logout"
            >
              <LogOut size={20} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8 space-y-10">
        
        {/* COMPOSE SECTION - "The Transfer Zone" */}
        <section>
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-1">
                <div 
                    className={`relative rounded-[20px] transition-all duration-300 ${isDragging ? 'bg-indigo-50 border-2 border-dashed border-indigo-500 scale-[0.99]' : 'bg-slate-50'}`}
                    onPaste={handlePaste}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                >
                    <div className="p-8">
                        <div className="flex flex-col md:flex-row gap-8">
                            {/* Left: Input Controls */}
                            <form onSubmit={handleSend} className="flex-1 space-y-6">
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 ml-1">Recipient</label>
                                    <div className="relative">
                                        <select 
                                            value={selectedRecipient}
                                            onChange={(e) => setSelectedRecipient(e.target.value)}
                                            className="w-full appearance-none bg-white border border-slate-200 text-slate-900 text-lg font-medium rounded-xl focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 block p-4 pr-10 outline-none transition-all shadow-sm"
                                        >
                                            {userList.map(u => (
                                                <option key={u.username} value={u.username}>{u.username} {u.username === currentUser ? '(You)' : ''}</option>
                                            ))}
                                            {userList.length === 0 && <option>Loading users...</option>}
                                        </select>
                                        <div className="absolute inset-y-0 right-0 flex items-center px-4 pointer-events-none text-slate-500">
                                            <svg className="w-4 h-4 fill-current" viewBox="0 0 20 20"><path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" /></svg>
                                        </div>
                                    </div>
                                </div>

                                <div>
                                     <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 ml-1">Message (Optional)</label>
                                    <textarea
                                        value={message}
                                        onChange={(e) => setMessage(e.target.value)}
                                        placeholder="Add a note..."
                                        className="w-full p-4 rounded-xl border border-slate-200 bg-white outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 min-h-[120px] resize-none text-slate-800 placeholder:text-slate-400 shadow-sm transition-all"
                                    />
                                </div>

                                <div className="flex items-center gap-4 pt-2">
                                     {/* File Trigger Button */}
                                    <div className="relative">
                                        <input
                                        type="file"
                                        id="file-upload"
                                        className="hidden"
                                        onChange={(e) => {
                                            if (e.target.files) setFiles(prev => [...prev, ...Array.from(e.target.files!)])
                                        }}
                                        multiple 
                                        />
                                        <label
                                        htmlFor="file-upload"
                                        className="flex items-center gap-2 px-5 py-3 rounded-xl cursor-pointer transition-all text-sm font-bold bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-200 hover:shadow-md active:scale-95"
                                        >
                                        <Upload size={18} />
                                        <span>Add Files</span>
                                        </label>
                                    </div>

                                    <div className="flex-1"></div>

                                    <button
                                        type="submit"
                                        disabled={isSending || (!message && files.length === 0)}
                                        className="bg-indigo-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2 shadow-lg shadow-indigo-600/20 active:scale-95"
                                    >
                                        {isSending ? <Loader2 className="animate-spin" size={20} /> : <Send size={20} />}
                                        Transfer
                                    </button>
                                </div>
                            </form>
                            
                            {/* Right: Drop Zone Visuals */}
                            <div className="flex-1 flex flex-col justify-center items-center border-2 border-dashed border-slate-200 rounded-2xl p-6 min-h-[200px] bg-slate-50/50">
                                {files.length === 0 ? (
                                    <div className="text-center text-slate-400">
                                        <div className="bg-white p-4 rounded-full inline-flex mb-4 shadow-sm">
                                            <Upload className="text-indigo-400" size={32} />
                                        </div>
                                        <p className="font-medium text-slate-600">Drag & Drop files here</p>
                                        <p className="text-sm mt-1">or paste screenshots (Ctrl+V)</p>
                                    </div>
                                ) : (
                                    <div className="w-full h-full overflow-y-auto max-h-[300px] pr-2 space-y-2">
                                         <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2 text-center">Ready to Send ({files.length})</p>
                                        {files.map((f, i) => (
                                        <div key={i} className="flex items-center justify-between bg-white p-3 rounded-xl border border-slate-200 shadow-sm animate-in zoom-in-50 duration-200">
                                            <div className="flex items-center gap-3 overflow-hidden">
                                                <div className="bg-indigo-50 p-2 rounded-lg text-indigo-600">
                                                    <FileText size={18} />
                                                </div>
                                                <span className="text-sm font-medium text-slate-700 truncate max-w-[150px]">{f.name}</span>
                                            </div>
                                            <button type="button" onClick={() => removeFile(i)} className="text-slate-300 hover:text-red-500 transition-colors p-1">
                                            <X size={16} />
                                            </button>
                                        </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                    
                    {/* Status Modals / Overlays */}
                    {isDragging && (
                        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-indigo-500/90 rounded-[20px] backdrop-blur-sm pointer-events-none animate-in fade-in duration-200">
                             <Upload className="text-white mb-4 animate-bounce" size={48} />
                            <p className="text-white font-bold text-2xl">Release to Attach</p>
                        </div>
                    )}
                </div>
            </div>
            
             {(uploadStatus === 'success' || uploadStatus === 'error') && (
                 <div className={`p-4 text-center text-sm font-medium ${uploadStatus === 'success' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                    {uploadStatus === 'success' ? (
                         <div className="flex items-center justify-center gap-2"><CheckCircle size={18} /> {statusMessage}</div>
                    ) : (
                        <div className="flex items-center justify-center gap-2"><AlertCircle size={18} /> {statusMessage}</div>
                    )}
                 </div>
             )}
          </div>
        </section>

        {/* INBOX SECTION - "Grid Layout" */}
        <section>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                Incoming Drops 
                <span className="bg-slate-200 text-slate-600 text-xs px-2 py-0.5 rounded-full">{history.length}</span>
            </h2>
            <button onClick={fetchHistory} className="group flex items-center gap-2 text-sm font-semibold text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-4 py-2 rounded-full transition-all">
               <span className="group-hover:rotate-180 transition-transform duration-500">↻</span> Refresh
            </button>
          </div>

          {loadingHistory ? (
             <div className="flex justify-center py-20">
               <Loader2 className="animate-spin text-indigo-600" size={40} />
             </div>
          ) : history.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400 bg-white rounded-3xl border border-dashed border-slate-200">
               <div className="bg-slate-50 p-6 rounded-full mb-4">
                 <Box size={40} className="text-slate-300" />
               </div>
               <p className="font-medium">Your inbox is empty</p>
               <p className="text-sm">Files sent to you will appear here</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {history.map((drop) => {
                 const displayFiles = drop.file_urls || (drop.file_url ? [drop.file_url] : [])

                 return (
                  <div key={drop.id} className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm hover:shadow-md transition-shadow group flex flex-col h-full">
                    <div className="flex justify-between items-start mb-4">
                        <div className="flex items-center gap-3">
                             <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 text-white flex items-center justify-center font-bold text-lg shadow-sm">
                                 {drop.username.charAt(0).toUpperCase()}
                             </div>
                             <div>
                                 <h3 className="font-bold text-slate-800">{drop.username}</h3>
                                 <p className="text-xs text-slate-500 flex items-center gap-1">
                                     <Clock size={10} />
                                     {new Date(drop.created_at).toLocaleString(undefined, {
                                         month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                                     })}
                                 </p>
                             </div>
                        </div>
                    </div>
                    
                    {drop.message && (
                        <div className="bg-slate-50 rounded-xl p-4 mb-4 flex-grow">
                             <p className="text-slate-700 whitespace-pre-wrap break-words leading-relaxed text-sm">
                                {drop.message}
                            </p>
                        </div>
                    )}
                    
                    {!drop.message && <div className="flex-grow"></div>}

                    {displayFiles.length > 0 && (
                      <div className="space-y-2 mt-auto">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Attachments ({displayFiles.length})</p>
                        {displayFiles.map((url, idx) => (
                           <a
                           key={idx}
                           href={url}
                           target="_blank"
                           rel="noopener noreferrer"
                           className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50 transition-all group/file bg-slate-50/50"
                         >
                           <div className="bg-white p-2 rounded-lg text-indigo-500 shadow-sm group-hover/file:text-indigo-600 group-hover/file:scale-110 transition-all border border-slate-100">
                             <FileText size={18} />
                           </div>
                           <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-slate-700 truncate group-hover/file:text-indigo-700">Attachment {displayFiles.length > 1 ? idx + 1 : ''}</p>
                                <p className="text-xs text-slate-400">Click to download</p>
                           </div>
                           <ArrowRight size={16} className="text-slate-300 group-hover/file:text-indigo-400 -ml-2" />
                         </a>
                        ))}
                      </div>
                    )}
                  </div>
                 )
              })}
            </div>
          )}
        </section>

      </main>
    </div>
  )
}
