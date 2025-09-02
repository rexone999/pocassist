'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { FileText, Upload, Loader2, Download, Search, Clock } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { marked } from 'marked'

// Cache interface
interface CachedSpaces {
  spaces: { key: string; name: string; id: string }[]
  timestamp: number
  expiresAt: number
}

export default function ConfluencePagesPage() {
  const [transcript, setTranscript] = useState('')
  const [generatedContent, setGeneratedContent] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [fileName, setFileName] = useState('')
  const [isRecording, setIsRecording] = useState(false)
  const [selectedLanguage, setSelectedLanguage] = useState('en-US')
  const recognitionRef = useRef<any>(null)
  const silenceTimerRef = useRef<any>(null)
  const sttDisplayRef = useRef<HTMLSpanElement>(null)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [savedTranscript, setSavedTranscript] = useState('')
  const lastTranscriptRef = useRef('')
  const [showModal, setShowModal] = useState(false)
  const [editableContent, setEditableContent] = useState('')
  const [showPreview, setShowPreview] = useState(false)
  const { toast } = useToast();
  const [spaceKey, setSpaceKey] = useState('');
  const [pageTitle, setPageTitle] = useState('');
  const [parentPageId, setParentPageId] = useState('');
  const [pages, setPages] = useState<{ id: string; title: string }[]>([]);
  const [pagesLoading, setPagesLoading] = useState(false);
  const [hasGeneratedContent, setHasGeneratedContent] = useState(false)
  const [showPublishModal, setShowPublishModal] = useState(false)
  
  // New optimized states for space selection
  const [spaceSearchQuery, setSpaceSearchQuery] = useState('')
  const [filteredSpaces, setFilteredSpaces] = useState<{ key: string; name: string; id: string }[]>([])
  const [spacesLoading, setSpacesLoading] = useState(false)
  const [showSpaceDropdown, setShowSpaceDropdown] = useState(false)
  const [recentSpaces, setRecentSpaces] = useState<{ key: string; name: string; id: string }[]>([])
  const [selectedPublishSpace, setSelectedPublishSpace] = useState('')
  const [publishPageTitle, setPublishPageTitle] = useState('')
  const [publishLoading, setPublishLoading] = useState(false)
  const [publishResult, setPublishResult] = useState<{ url?: string; error?: string } | null>(null)
  
  // Debounce timer for search
  const searchTimeoutRef = useRef<NodeJS.Timeout>()

  // Cache management functions
  const getCachedSpaces = useCallback((): CachedSpaces | null => {
    if (typeof window === 'undefined') return null
    
    const cached = localStorage.getItem('confluence_spaces_cache')
    if (!cached) return null
    
    try {
      const parsed: CachedSpaces = JSON.parse(cached)
      if (Date.now() < parsed.expiresAt) {
        return parsed
      }
      // Cache expired, remove it
      localStorage.removeItem('confluence_spaces_cache')
      return null
    } catch {
      localStorage.removeItem('confluence_spaces_cache')
      return null
    }
  }, [])

  const setCachedSpaces = useCallback((spaces: { key: string; name: string; id: string }[]) => {
    if (typeof window === 'undefined') return
    
    const cacheData: CachedSpaces = {
      spaces,
      timestamp: Date.now(),
      expiresAt: Date.now() + (60 * 60 * 1000) // 1 hour cache
    }
    localStorage.setItem('confluence_spaces_cache', JSON.stringify(cacheData))
  }, [])

  const addToRecentSpaces = useCallback((space: { key: string; name: string; id: string }) => {
    if (typeof window === 'undefined') return
    
    const recent = JSON.parse(localStorage.getItem('confluence_recent_spaces') || '[]')
    const updated = [space, ...recent.filter((s: any) => s.key !== space.key)].slice(0, 5)
    localStorage.setItem('confluence_recent_spaces', JSON.stringify(updated))
    setRecentSpaces(updated)
  }, [])

  const getRecentSpaces = useCallback((): { key: string; name: string; id: string }[] => {
    if (typeof window === 'undefined') return []
    
    try {
      return JSON.parse(localStorage.getItem('confluence_recent_spaces') || '[]')
    } catch {
      return []
    }
  }, [])

  // Load recent spaces on component mount
  useEffect(() => {
    const recent = getRecentSpaces()
    setRecentSpaces(recent)
  }, [getRecentSpaces])

  // Fetch spaces with search
  const fetchSpaces = useCallback(async (searchQuery: string = '') => {
    setSpacesLoading(true)
    try {
      const params = new URLSearchParams()
      if (searchQuery.trim()) {
        params.append('search', searchQuery.trim())
        params.append('limit', '20') // Limit search results
      } else {
        params.append('limit', '10') // Limit recent results
      }
      
      const response = await fetch(`/api/get-confluence-spaces?${params}`)
      const data = await response.json()
      
      if (data.success) {
        const spaces = data.spaces || []
        setFilteredSpaces(spaces)
        
        // Cache recent spaces if no search query
        if (!searchQuery.trim()) {
          setCachedSpaces(spaces)
        }
        
        return spaces
      } else {
        toast({ title: 'Error', description: data.error || 'Failed to fetch spaces', variant: 'destructive' })
        return []
      }
    } catch (error) {
      console.error('Error fetching spaces:', error)
      toast({ title: 'Error', description: 'Failed to fetch spaces', variant: 'destructive' })
      return []
    } finally {
      setSpacesLoading(false)
    }
  }, [setCachedSpaces, toast])

  // Debounced search
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current)
    }

    if (spaceSearchQuery.trim()) {
      searchTimeoutRef.current = setTimeout(() => {
        fetchSpaces(spaceSearchQuery)
      }, 300) // 300ms debounce
    } else {
      // Show cached/recent spaces when search is cleared
      const cached = getCachedSpaces()
      if (cached) {
        setFilteredSpaces(cached.spaces)
      } else {
        setFilteredSpaces(recentSpaces)
      }
    }

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current)
      }
    }
  }, [spaceSearchQuery, fetchSpaces, getCachedSpaces, recentSpaces])

  // Load initial spaces when modal opens
  useEffect(() => {
    if (showPublishModal) {
      const cached = getCachedSpaces()
      if (cached) {
        setFilteredSpaces(cached.spaces)
      } else {
        fetchSpaces('') // Load recent spaces
      }
    }
  }, [showPublishModal, getCachedSpaces, fetchSpaces])

  // Handle click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Element
      if (!target.closest('.space-search-container')) {
        setShowSpaceDropdown(false)
      }
    }

    if (showSpaceDropdown) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [showSpaceDropdown])

  // Fetch pages when spaceKey changes
  useEffect(() => {
    if (spaceKey.trim()) {
      setPagesLoading(true);
      fetch(`/api/publish-confluence-page?spaceKey=${encodeURIComponent(spaceKey)}`)
        .then(res => res.json())
        .then(data => {
          if (data.success) setPages(data.pages);
          else setPages([]);
        })
        .catch(() => setPages([]))
        .finally(() => setPagesLoading(false));
    } else {
      setPages([]);
    }
  }, [spaceKey]);

  useEffect(() => {
    // Initialize Speech Recognition
    if (typeof window !== 'undefined' && ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      recognitionRef.current = new SpeechRecognition()
      recognitionRef.current.continuous = true
      recognitionRef.current.interimResults = true
      recognitionRef.current.lang = selectedLanguage

      recognitionRef.current.onstart = function() {
        setIsRecording(true)
        resetSilenceTimer()
      }
      recognitionRef.current.onresult = function(event: any) {
        let fullTranscript = ''
        for (let i = 0; i < event.results.length; i++) {
          fullTranscript += event.results[i][0].transcript
        }
        // Only add the new part
        if (fullTranscript.length > lastTranscriptRef.current.length) {
          const newPart = fullTranscript.slice(lastTranscriptRef.current.length)
          setTranscript(prev => prev + newPart)
          lastTranscriptRef.current = fullTranscript
        }
        resetSilenceTimer()
      }
      recognitionRef.current.onerror = function(event: any) {
        stopSTT()
        alert('Speech recognition error: ' + event.error)
      }
      recognitionRef.current.onend = function() {
        stopSTT()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaused, savedTranscript])

  function startSTT() {
    if (recognitionRef.current && !isRecording) {
      recognitionRef.current.lang = selectedLanguage
      recognitionRef.current.start()
    }
  }
  function stopSTT() {
    if (recognitionRef.current && isRecording) {
      recognitionRef.current.stop()
      setIsRecording(false)
      clearSilenceTimer()
    }
  }
  function resetSilenceTimer() {
    clearSilenceTimer()
    silenceTimerRef.current = setTimeout(() => {
      if (isRecording) {
        stopSTT()
      }
    }, 3000)
  }
  function clearSilenceTimer() {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current)
      silenceTimerRef.current = null
    }
  }

  function pauseSTT() {
    if (recognitionRef.current && isRecording) {
      recognitionRef.current.stop()
      setIsPaused(true)
      setSavedTranscript(transcript)
      clearSilenceTimer()
    }
  }
  function resumeSTT() {
    if (recognitionRef.current && isPaused) {
      recognitionRef.current.lang = selectedLanguage
      recognitionRef.current.start()
      setIsPaused(false)
    }
  }

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      setFileName(file.name)
      const reader = new FileReader()
      reader.onload = (e) => {
        const text = e.target?.result as string
        setTranscript(text)
      }
      reader.readAsText(file)
    }
  }

  // Audio file upload handler
  const handleAudioUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setIsTranscribing(true)
    try {
      const formData = new FormData()
      formData.append('audio', file)
      const response = await fetch('/api/transcribe-audio', {
        method: 'POST',
        body: formData,
      })
      if (!response.ok) throw new Error('Failed to transcribe audio')
      const data = await response.json()
      setTranscript(data.transcript || '')
    } catch (err) {
      alert('Error transcribing audio. Please try again.')
    } finally {
      setIsTranscribing(false)
    }
  }

  const processTranscript = async () => {
    if (!transcript.trim()) return

    setIsProcessing(true)
    try {
      const response = await fetch('/api/process-transcript', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          transcript: transcript,
          fileName: fileName || 'Meeting Transcript'
        }),
      })

      if (!response.ok) {
        throw new Error('Failed to process transcript')
      }

      const data = await response.json()
      setGeneratedContent(data.content)
      setEditableContent(data.content)
      setHasGeneratedContent(true)
      setShowModal(true)
    } catch (error) {
      console.error('Error processing transcript:', error)
      setGeneratedContent('Error processing transcript. Please try again.')
      setEditableContent('Error processing transcript. Please try again.')
      setShowModal(true)
    } finally {
      setIsProcessing(false)
    }
  }

  const downloadContent = () => {
    const element = document.createElement('a')
    const file = new Blob([editableContent], { type: 'text/plain' })
    element.href = URL.createObjectURL(file)
    element.download = `${fileName || 'requirements'}.txt`
    document.body.appendChild(element)
    element.click()
    document.body.removeChild(element)
  }

  // Add this function to convert Markdown to Confluence Storage Format
  const convertMarkdownToConfluenceFormat = (markdown: string): string => {
    // Simple markdown to HTML conversion
    let html = markdown
      // Convert headers
      .replace(/^### (.*$)/gim, '<h3>$1</h3>')
      .replace(/^## (.*$)/gim, '<h2>$1</h2>')
      .replace(/^# (.*$)/gim, '<h1>$1</h1>')
      // Convert bold and italic
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      // Convert lists
      .replace(/^\* (.*$)/gim, '<li>$1</li>')
      .replace(/^- (.*$)/gim, '<li>$1</li>')
      // Convert paragraphs
      .replace(/\n\n/g, '</p><p>')
      .replace(/^(?!<[h|u|o|l])(.*$)/gim, '<p>$1</p>')
      // Clean up
      .replace(/<p><\/p>/g, '')
      .replace(/<p><p>/g, '<p>')
      .replace(/<\/p><\/p>/g, '</p>')

    // Clean up and format for Confluence with enhanced styling
    const confluenceHtml = html
      // Remove extra line breaks that might cause spacing issues
      .replace(/\n\n/g, '<br/><br/>')
      .replace(/\n/g, '<br/>')
      // Enhanced heading styles with better typography
      .replace(/<h1>/g, '<h1 style="margin-top: 32px; margin-bottom: 20px; font-size: 28px; font-weight: 700; color: #172B4D; border-bottom: 2px solid #0052CC; padding-bottom: 8px;">')
      .replace(/<h2>/g, '<h2 style="margin-top: 24px; margin-bottom: 16px; font-size: 22px; font-weight: 600; color: #172B4D;">')
      .replace(/<h3>/g, '<h3 style="margin-top: 20px; margin-bottom: 12px; font-size: 18px; font-weight: 600; color: #172B4D;">')
      // Enhanced paragraph and list styling
      .replace(/<p>/g, '<p style="margin-bottom: 16px; line-height: 1.6; color: #172B4D;">')
      .replace(/<ul>/g, '<ul style="margin-bottom: 16px; padding-left: 20px;">')
      .replace(/<ol>/g, '<ol style="margin-bottom: 16px; padding-left: 20px;">')
      .replace(/<li>/g, '<li style="margin-bottom: 8px; line-height: 1.5;">')
      // Enhanced text styling
      .replace(/<strong>/g, '<strong style="font-weight: 700; color: #172B4D;">')
      .replace(/<em>/g, '<em style="font-style: italic; color: #172B4D;">')
      // Enhanced code styling
      .replace(/<code>/g, '<code style="background-color: #F4F5F7; padding: 3px 6px; border-radius: 4px; font-family: \'Monaco\', \'Menlo\', \'Ubuntu Mono\', monospace; font-size: 13px; color: #172B4D; border: 1px solid #DFE1E6;">')
      .replace(/<pre>/g, '<pre style="background-color: #F4F5F7; padding: 20px; border-radius: 8px; overflow-x: auto; margin-bottom: 16px; border: 1px solid #DFE1E6; font-family: \'Monaco\', \'Menlo\', \'Ubuntu Mono\', monospace; font-size: 13px; line-height: 1.5;">')
      // Add some Confluence-specific styling
      .replace(/<blockquote>/g, '<blockquote style="border-left: 4px solid #0052CC; padding-left: 16px; margin: 16px 0; background-color: #F4F5F7; padding: 12px; border-radius: 4px;">')
      // Clean up any empty paragraphs
      .replace(/<p><\/p>/g, '')
      // Ensure proper spacing between sections
      .replace(/<\/h1>/g, '</h1><div style="margin-bottom: 8px;"></div>')
      .replace(/<\/h2>/g, '</h2><div style="margin-bottom: 6px;"></div>')
      .replace(/<\/h3>/g, '</h3><div style="margin-bottom: 4px;"></div>')

    return confluenceHtml
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="w-full max-w-7xl mx-auto p-6">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">📄 Confluence Pages</h1>
          <p className="text-gray-600">Transform meeting transcripts into detailed requirement documents</p>
        </div>
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Upload className="h-5 w-5" />
              <span>Meeting Transcript Input</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {/* STT Controls */}
            <div className="flex items-center space-x-2 mb-2">
              <button id="mic-btn" type="button" onClick={isRecording ? stopSTT : startSTT} className={`px-2 py-1 rounded ${isRecording ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`}>{isRecording ? '⏹️ Stop' : '🎤 Start'}</button>
              {isRecording && !isPaused && (
                <button type="button" onClick={pauseSTT} className="px-2 py-1 rounded bg-yellow-100 text-yellow-700">⏸️ Pause</button>
              )}
              {isPaused && (
                <button type="button" onClick={resumeSTT} className="px-2 py-1 rounded bg-green-100 text-green-700">▶️ Resume</button>
              )}
              <select id="language-selector" value={selectedLanguage} onChange={e => setSelectedLanguage(e.target.value)} className="border rounded px-2 py-1">
                <option value="en-US">English (US)</option>
                <option value="hi-IN">Hindi</option>
                {/* Add more languages as needed */}
              </select>
              <span ref={sttDisplayRef} className="text-xs text-gray-500">{isRecording ? (isPaused ? 'Paused' : 'Listening...') : ''}</span>
            </div>
            {/* Audio Upload */}
            <div className="mb-2">
              <label htmlFor="file-upload" className="cursor-pointer text-blue-700 underline">
                {isTranscribing ? 'Transcribing audio...' : 'Click to upload transcript or audio file'}
              </label>
              <input
                id="file-upload"
                type="file"
                accept=".txt,.md,.doc,.docx,audio/mp3,audio/wav,audio/m4a"
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.type.startsWith('audio/')) {
                    handleAudioUpload(e);
                  } else {
                    handleFileUpload(e);
                  }
                }}
                className="hidden"
                disabled={isTranscribing}
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-2">
                Transcript Content
              </label>
              <Textarea
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder="Paste your meeting transcript here.."
                className="w-full resize-none text-sm"
                rows={10}
              />
            </div>
            <div className="mt-4 flex space-x-2">
              <Button
                onClick={processTranscript}
                disabled={!transcript.trim() || isProcessing}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <FileText className="h-4 w-4 mr-2" />
                    Generate Requirements
                  </>
                )}
              </Button>
              {hasGeneratedContent && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setEditableContent(generatedContent)
                    setShowModal(true)
                  }}
                  className="bg-green-600 hover:bg-green-700 text-white"
                >
                  View Previous Result
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => {
                  setTranscript('')
                  setGeneratedContent('')
                  setEditableContent('')
                  setFileName('')
                  setHasGeneratedContent(false)
                }}
              >
                Clear
              </Button>
            </div>
          </CardContent>
        </Card>
        {/* Modal for output */}
        <Dialog open={showModal} onOpenChange={setShowModal}>
          <DialogContent className="max-w-5xl w-full bg-white">
            <DialogHeader>
              <DialogTitle>Generated Requirements Document</DialogTitle>
            </DialogHeader>
            <div className="mt-2 bg-white p-6 rounded shadow border">
              <div className="prose prose-lg max-w-none bg-white p-4 rounded min-h-[50vh] h-[60vh] overflow-y-auto border">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    h1: ({ children }) => <h1 className="text-3xl font-bold mt-8 mb-4 text-blue-900">{children}</h1>,
                    h2: ({ children }) => <h2 className="text-2xl font-bold mt-6 mb-3 text-blue-800">{children}</h2>,
                    h3: ({ children }) => <h3 className="text-xl font-semibold mt-5 mb-2 text-blue-700">{children}</h3>,
                    p: ({ children }) => <p className="mb-4 text-gray-800">{children}</p>,
                    ul: ({ children }) => <ul className="list-disc pl-6 mb-4">{children}</ul>,
                    li: ({ children }) => <li className="mb-1">{children}</li>,
                    strong: ({ children }) => <strong className="font-semibold text-gray-900">{children}</strong>,
                  }}
                >
                  {editableContent}
                </ReactMarkdown>
              </div>
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" className="bg-blue-600 hover:bg-blue-700 text-white">Close</Button>
              </DialogClose>
              <Button type="button" className="bg-gray-600 hover:bg-gray-700 text-white ml-2" onClick={downloadContent}>
                <Download className="h-4 w-4 mr-2" />
                Download as Text
              </Button>
              <Button type="button" className="bg-green-600 hover:bg-green-700 text-white ml-2" onClick={() => {
                setPublishPageTitle(pageTitle || 'Requirements Document')
                setShowPublishModal(true)
              }}>Publish to Confluence</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {/* Publish Modal */}
        <Dialog open={showPublishModal} onOpenChange={setShowPublishModal}>
          <DialogContent className="max-w-lg w-full bg-white">
            <DialogHeader>
              <DialogTitle>Publish to Confluence</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Select Space</label>
                <div className="relative space-search-container">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      value={spaceSearchQuery}
                      onChange={(e) => setSpaceSearchQuery(e.target.value)}
                      placeholder="Search spaces or type space key..."
                      className="pl-10 pr-4 bg-white"
                      onFocus={() => setShowSpaceDropdown(true)}
                    />
                  </div>
                  
                  {showSpaceDropdown && (
                    <div className="absolute z-50 w-full mt-1 bg-white border border-gray-200 rounded-md shadow-lg max-h-60 overflow-y-auto">
                      {spacesLoading ? (
                        <div className="p-3 text-center text-gray-500">
                          <Loader2 className="h-4 w-4 animate-spin mx-auto mb-2" />
                          Searching spaces...
                        </div>
                      ) : filteredSpaces.length > 0 ? (
                        <div>
                          {recentSpaces.length > 0 && !spaceSearchQuery && (
                            <div className="px-3 py-2 text-xs font-medium text-gray-500 bg-gray-50 border-b">
                              <Clock className="h-3 w-3 inline mr-1" />
                              Recently Used
                            </div>
                          )}
                          {filteredSpaces.map(space => (
                            <button
                              key={space.key}
                              onClick={() => {
                                setSelectedPublishSpace(space.key)
                                setShowSpaceDropdown(false)
                                setSpaceSearchQuery('')
                                addToRecentSpaces(space)
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-gray-50 focus:bg-gray-50 focus:outline-none"
                            >
                              <div className="font-mono text-xs text-gray-600">{space.key}</div>
                              <div className="text-sm text-gray-900">{space.name}</div>
                            </button>
                          ))}
                        </div>
                      ) : spaceSearchQuery ? (
                        <div className="p-3 text-center text-gray-500">
                          No spaces found matching "{spaceSearchQuery}"
                        </div>
                      ) : (
                        <div className="p-3 text-center text-gray-500">
                          Start typing to search spaces
                        </div>
                      )}
                    </div>
                  )}
                </div>
                
                {selectedPublishSpace && (
                  <div className="mt-2 p-2 bg-blue-50 rounded border">
                    <div className="text-sm">
                      <span className="font-medium">Selected:</span> {selectedPublishSpace}
                    </div>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Page Title</label>
                <Input
                  value={publishPageTitle}
                  onChange={e => setPublishPageTitle(e.target.value)}
                  placeholder="Enter page title"
                  className="w-full"
                />
              </div>
              {publishResult && publishResult.url && (
                <div className="text-green-700 text-sm">Published! <a href={publishResult.url} target="_blank" rel="noopener noreferrer" className="underline">View Page</a></div>
              )}
              {publishResult && publishResult.error && (
                <div className="text-red-600 text-sm">{publishResult.error}</div>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                className="bg-green-600 hover:bg-green-700 text-white"
                disabled={!selectedPublishSpace || !publishPageTitle || publishLoading}
                onClick={async () => {
                  setPublishLoading(true)
                  setPublishResult(null)
                  try {
                    // Convert markdown to Confluence format
                    const confluenceContent = convertMarkdownToConfluenceFormat(editableContent)
                    
                    const res = await fetch('/api/publish-confluence-page', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        spaceKey: selectedPublishSpace,
                        title: publishPageTitle,
                        content: confluenceContent, // Use converted content
                      })
                    })
                    const data = await res.json()
                    if (data.success) {
                      setPublishResult({ url: data.url })
                      toast({ title: 'Success', description: 'Published to Confluence!' })
                    } else {
                      setPublishResult({ error: data.error || 'Failed to publish' })
                      toast({ title: 'Error', description: data.error || 'Failed to publish', variant: 'destructive' })
                    }
                  } catch (err) {
                    setPublishResult({ error: 'Failed to publish' })
                    toast({ title: 'Error', description: 'Failed to publish', variant: 'destructive' })
                  } finally {
                    setPublishLoading(false)
                  }
                }}
              >
                {publishLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                Publish
              </Button>
              <Button type="button" variant="outline" onClick={() => setShowPublishModal(false)}>Cancel</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}
