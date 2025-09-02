"use client"

import { useState, useEffect, useMemo } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Loader2, RefreshCw, CheckCircle, AlertCircle, Search, Database } from "lucide-react"
import { useToast } from "@/hooks/use-toast"

interface JiraProject {
  key: string
  name: string
  id: string
}

interface ConfluenceSpace {
  key: string
  name: string
  id: string
}

interface ConfluencePage {
  id: string
  title: string
  spaceKey: string
}

export default function SyncRAGPage() {
  const [jiraProjects, setJiraProjects] = useState<JiraProject[]>([])
  const [confluenceSpaces, setConfluenceSpaces] = useState<ConfluenceSpace[]>([])
  const [confluencePages, setConfluencePages] = useState<ConfluencePage[]>([])
  
  // Jira sync state
  const [selectedJiraProject, setSelectedJiraProject] = useState<string>("")
  const [jiraSearchQuery, setJiraSearchQuery] = useState<string>("")
  const [jiraSyncProgress, setJiraSyncProgress] = useState<number>(0)
  const [isJiraSyncing, setIsJiraSyncing] = useState<boolean>(false)
  const [jiraLastSync, setJiraLastSync] = useState<string>("")
  
  // Confluence sync state
  const [selectedConfluenceSpace, setSelectedConfluenceSpace] = useState<string>("")
  const [confluenceSearchQuery, setConfluenceSearchQuery] = useState<string>("")
  const [confluenceSyncProgress, setConfluenceSyncProgress] = useState<number>(0)
  const [isConfluenceSyncing, setIsConfluenceSyncing] = useState<boolean>(false)
  const [confluenceLastSync, setConfluenceLastSync] = useState<string>("")
  const [isConfluenceSpacesLoading, setIsConfluenceSpacesLoading] = useState(false)
  const [confluenceSpacesError, setConfluenceSpacesError] = useState<string | null>(null)
  const [selectedConfluencePages, setSelectedConfluencePages] = useState<string[]>([])
  
  // URL ingestion state
  const [confluenceUrl, setConfluenceUrl] = useState('')
  const [urlIngestionLoading, setUrlIngestionLoading] = useState(false)
  const [urlIngestionResult, setUrlIngestionResult] = useState<{ success: boolean; message: string; pageTitle?: string } | null>(null)
  
  const { toast } = useToast()

  // Computed filtered lists
  const filteredJiraProjects = useMemo(() => {
    if (!jiraSearchQuery.trim()) return jiraProjects
    const query = jiraSearchQuery.toLowerCase()
    return jiraProjects.filter(project => 
      project.name.toLowerCase().includes(query) || 
      project.key.toLowerCase().includes(query)
    )
  }, [jiraProjects, jiraSearchQuery])

  // Load Jira projects on component mount
  useEffect(() => {
    loadJiraProjects()
  }, [])

  // Only fetch spaces from backend on search (no initial load, no fallback)
  useEffect(() => {
    if (confluenceSearchQuery.trim() === "") {
      setConfluenceSpaces([])
      setConfluenceSpacesError(null)
      return
    }
    setIsConfluenceSpacesLoading(true)
    setConfluenceSpacesError(null)
    fetch(`/api/get-confluence-spaces?search=${encodeURIComponent(confluenceSearchQuery.trim())}&limit=20`)
      .then(async (res) => {
        const data = await res.json()
        if (data.success) {
          setConfluenceSpaces(data.spaces || [])
        } else {
          setConfluenceSpaces([])
          setConfluenceSpacesError(data.error || "No results found")
        }
      })
      .catch((err) => {
        setConfluenceSpaces([])
        setConfluenceSpacesError("Failed to fetch spaces")
      })
      .finally(() => setIsConfluenceSpacesLoading(false))
  }, [confluenceSearchQuery])

  // Load Confluence pages when space is selected
  useEffect(() => {
    if (selectedConfluenceSpace) {
      loadConfluencePages(selectedConfluenceSpace)
    }
  }, [selectedConfluenceSpace])

  // When a new space is selected, clear selected pages
  useEffect(() => {
    setSelectedConfluencePages([])
  }, [selectedConfluenceSpace])

  const loadJiraProjects = async () => {
    try {
      const response = await fetch('/api/get-jira-projects')
      if (response.ok) {
        const data = await response.json()
        setJiraProjects(data.projects || [])
      }
    } catch (error) {
      console.error('Failed to load Jira projects:', error)
      toast({
        title: "Error",
        description: "Failed to load Jira projects",
        variant: "destructive",
      })
    }
  }

  const loadConfluencePages = async (spaceKey: string) => {
    try {
      console.log(`Loading Confluence pages for space: ${spaceKey}`)
      const response = await fetch(`/api/get-confluence-pages?spaceKey=${spaceKey}`)
      console.log('Confluence pages response status:', response.status)
      
      if (response.ok) {
        const data = await response.json()
        console.log('Confluence pages data:', data)
        setConfluencePages(data.pages || [])
        
        if (data.pages && data.pages.length > 0) {
          toast({
            title: "Success",
            description: `Loaded ${data.pages.length} pages from space: ${spaceKey}`,
          })
        } else {
          toast({
            title: "Info",
            description: `No pages found in space: ${spaceKey}`,
          })
        }
      } else {
        const errorData = await response.json()
        console.error('Confluence pages API error:', errorData)
        toast({
          title: "Error",
          description: `Failed to load pages: ${errorData.details || errorData.error || 'Unknown error'}`,
          variant: "destructive",
        })
        setConfluencePages([])
      }
    } catch (error) {
      console.error('Failed to load Confluence pages:', error)
      toast({
        title: "Error",
        description: "Failed to load Confluence pages",
        variant: "destructive",
      })
      setConfluencePages([])
    }
  }

  const syncJiraProject = async () => {
    if (!selectedJiraProject) {
      toast({
        title: "Error",
        description: "Please select a Jira project",
        variant: "destructive",
      })
      return
    }

    setIsJiraSyncing(true)
    setJiraSyncProgress(0)

    try {
      // Simulate progress updates
      const progressInterval = setInterval(() => {
        setJiraSyncProgress(prev => {
          if (prev >= 90) {
            clearInterval(progressInterval)
            return prev
          }
          return prev + Math.random() * 10
        })
      }, 500)

      const response = await fetch('/api/rag/ingest-jira', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ projectKey: selectedJiraProject }),
      })

      clearInterval(progressInterval)
      setJiraSyncProgress(100)

      if (response.ok) {
        const data = await response.json()
        setJiraLastSync(new Date().toLocaleString())
        toast({
          title: "Success",
          description: `Successfully synced Jira project: ${selectedJiraProject}`,
        })
      } else {
        throw new Error('Sync failed')
      }
    } catch (error) {
      console.error('Jira sync error:', error)
      toast({
        title: "Error",
        description: "Failed to sync Jira project",
        variant: "destructive",
      })
    } finally {
      setIsJiraSyncing(false)
      setTimeout(() => setJiraSyncProgress(0), 2000)
    }
  }

  const syncConfluenceSpace = async () => {
    if (!selectedConfluenceSpace || selectedConfluencePages.length === 0) {
      toast({
        title: "Error",
        description: "Please select a space and at least one page",
        variant: "destructive",
      })
      return
    }

    setIsConfluenceSyncing(true)
    setConfluenceSyncProgress(0)

    try {
      // Simulate progress updates
      const progressInterval = setInterval(() => {
        setConfluenceSyncProgress(prev => {
          if (prev >= 90) {
            clearInterval(progressInterval)
            return prev
          }
          return prev + Math.random() * 10
        })
      }, 500)

      const response = await fetch('/api/rag/ingest-confluence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spaceKey: selectedConfluenceSpace, pageIds: selectedConfluencePages }),
      })

      clearInterval(progressInterval)
      setConfluenceSyncProgress(100)

      if (response.ok) {
        const data = await response.json()
        setConfluenceLastSync(new Date().toLocaleString())
        toast({
          title: "Success",
          description: `Successfully synced Confluence space: ${selectedConfluenceSpace}`,
        })
      } else {
        throw new Error('Sync failed')
      }
    } catch (error) {
      console.error('Confluence sync error:', error)
      toast({
        title: "Error",
        description: "Failed to sync Confluence space",
        variant: "destructive",
      })
    } finally {
      setIsConfluenceSyncing(false)
      setTimeout(() => setConfluenceSyncProgress(0), 2000)
    }
  }

  const ingestConfluenceUrl = async () => {
    if (!confluenceUrl.trim()) {
      toast({ title: "Error", description: "Please enter a Confluence URL", variant: "destructive" })
      return
    }

    setUrlIngestionLoading(true)
    setUrlIngestionResult(null)

    try {
      const response = await fetch('/api/rag/ingest-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: confluenceUrl.trim() }),
      })

      const data = await response.json()

      if (response.ok) {
        setUrlIngestionResult({
          success: true,
          message: data.message,
          pageTitle: data.pageTitle
        })
        toast({ title: "Success", description: `Successfully ingested: ${data.pageTitle}` })
        setConfluenceUrl('') // Clear the input
      } else {
        setUrlIngestionResult({
          success: false,
          message: data.error || 'Failed to ingest URL'
        })
        toast({ title: "Error", description: data.error || 'Failed to ingest URL', variant: "destructive" })
      }
    } catch (error) {
      console.error('Error ingesting URL:', error)
      setUrlIngestionResult({
        success: false,
        message: 'Network error occurred'
      })
      toast({ title: "Error", description: "Network error occurred", variant: "destructive" })
    } finally {
      setUrlIngestionLoading(false)
    }
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center space-x-2 mb-6">
        <Database className="h-8 w-8 text-blue-600" />
        <h1 className="text-3xl font-bold">RAG Database Sync</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Jira Sync Section */}
        <Card className="bg-white">
          <CardHeader className="bg-white">
            <CardTitle className="flex items-center space-x-2">
              <RefreshCw className="h-5 w-5" />
              <span>Sync Jira Project</span>
            </CardTitle>
            <CardDescription>
              Sync all issues and tickets from a Jira project to the RAG database
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 bg-white">
            {/* Project Search */}
            <div className="space-y-2 bg-white">
              <label className="text-sm font-medium">Search Projects</label>
              <div className="relative bg-white">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input
                  placeholder="Search by project name or key..."
                  value={jiraSearchQuery}
                  onChange={(e) => setJiraSearchQuery(e.target.value)}
                  className="pl-10 bg-white"
                />
              </div>
            </div>

            {/* Project Selection */}
            <div className="space-y-2 bg-white">
              <label className="text-sm font-medium">Select Project</label>
              <Select value={selectedJiraProject} onValueChange={setSelectedJiraProject}>
                <SelectTrigger className="bg-white">
                  <SelectValue placeholder="Choose a Jira project" />
                </SelectTrigger>
                <SelectContent className="bg-white">
                  {filteredJiraProjects.map((project) => (
                    <SelectItem key={project.key} value={project.key} className="bg-white">
                      <div className="flex items-center space-x-2">
                        <span className="font-mono text-sm">{project.key}</span>
                        <span className="text-gray-500">-</span>
                        <span>{project.name}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Progress Bar */}
            {isJiraSyncing && (
              <div className="space-y-2 bg-white">
                <div className="flex justify-between text-sm">
                  <span>Syncing...</span>
                  <span>{Math.round(jiraSyncProgress)}%</span>
                </div>
                <Progress value={jiraSyncProgress} className="w-full bg-white" />
              </div>
            )}

            {/* Sync Button */}
            <Button
              onClick={syncJiraProject}
              disabled={isJiraSyncing || !selectedJiraProject}
              className="w-full"
            >
              {isJiraSyncing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Syncing...
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Sync Jira Project
                </>
              )}
            </Button>

            {/* Last Sync Status */}
            {jiraLastSync && (
              <div className="flex items-center space-x-2 text-sm text-green-600 bg-white">
                <CheckCircle className="h-4 w-4" />
                <span>Last synced: {jiraLastSync}</span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Confluence Sync Section */}
        <Card className="bg-white">
          <CardHeader className="bg-white">
            <CardTitle className="flex items-center space-x-2">
              <RefreshCw className="h-5 w-5" />
              <span>Sync Confluence Space</span>
            </CardTitle>
            <CardDescription>
              Sync all pages from a Confluence space to the RAG database
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 bg-white">
            {/* Space Search */}
            <div className="space-y-2 bg-white">
              <label className="text-sm font-medium">Search Spaces</label>
              <div className="relative bg-white">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input
                  placeholder="Search by space name or key..."
                  value={confluenceSearchQuery}
                  onChange={(e) => setConfluenceSearchQuery(e.target.value)}
                  className="pl-10 bg-white"
                />
              </div>
            </div>

            {/* Space Selection */}
            <div className="space-y-2 bg-white">
              <label className="text-sm font-medium">Select Space</label>
              <Select value={selectedConfluenceSpace} onValueChange={setSelectedConfluenceSpace}>
                <SelectTrigger className="bg-white">
                  <SelectValue placeholder="Choose a Confluence space" />
                </SelectTrigger>
                <SelectContent className="bg-white">
                  {confluenceSearchQuery.trim() === "" ? null :
                    isConfluenceSpacesLoading ? (
                      <div className="p-3 text-center text-gray-500">
                        <Loader2 className="h-4 w-4 animate-spin mx-auto mb-2" />
                        Searching spaces...
                      </div>
                    ) : confluenceSpaces.length > 0 ? (
                      confluenceSpaces.map((space) => (
                        <SelectItem key={space.key} value={space.key} className="bg-white">
                          <div className="flex items-center space-x-2">
                            <span className="font-mono text-sm">{space.key}</span>
                            <span className="text-gray-500">-</span>
                            <span>{space.name}</span>
                          </div>
                        </SelectItem>
                      ))
                    ) : confluenceSpacesError ? (
                      <div className="p-3 text-center text-red-500">{confluenceSpacesError}</div>
                    ) : (
                      <div className="p-3 text-center text-gray-500">No results found</div>
                    )
                  }
                </SelectContent>
              </Select>
            </div>

            {/* Pages List */}
            {selectedConfluenceSpace && confluencePages.length > 0 && (
              <div className="space-y-2 bg-white">
                <label className="text-sm font-medium">Select Pages to Sync</label>
                <div className="max-h-48 overflow-y-auto space-y-1 bg-white border rounded p-2">
                  {confluencePages.map((page) => (
                    <label key={page.id} className="flex items-center space-x-2 text-sm p-1 hover:bg-gray-50 rounded cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedConfluencePages.includes(page.id)}
                        onChange={e => {
                          if (e.target.checked) {
                            setSelectedConfluencePages(prev => [...prev, page.id])
                          } else {
                            setSelectedConfluencePages(prev => prev.filter(id => id !== page.id))
                          }
                        }}
                      />
                      <span className="font-mono text-xs text-gray-600">{page.id}</span>
                      <span className="text-gray-900">{page.title}</span>
                    </label>
                  ))}
                </div>
                <div className="text-xs text-gray-500 mt-1">{selectedConfluencePages.length} page(s) selected</div>
              </div>
            )}

            {/* Progress Bar */}
            {isConfluenceSyncing && (
              <div className="space-y-2 bg-white">
                <div className="flex justify-between text-sm">
                  <span>Syncing...</span>
                  <span>{Math.round(confluenceSyncProgress)}%</span>
                </div>
                <Progress value={confluenceSyncProgress} className="w-full bg-white" />
              </div>
            )}

            {/* Sync Button */}
            <Button
              onClick={syncConfluenceSpace}
              disabled={isConfluenceSyncing || !selectedConfluenceSpace}
              className="w-full"
            >
              {isConfluenceSyncing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Syncing...
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Sync Confluence Space
                </>
              )}
            </Button>

            {/* Last Sync Status */}
            {confluenceLastSync && (
              <div className="flex items-center space-x-2 text-sm text-green-600 bg-white">
                <CheckCircle className="h-4 w-4" />
                <span>Last synced: {confluenceLastSync}</span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* URL-based Ingestion Section */}
        <Card className="bg-white">
          <CardHeader>
            <h3 className="text-xl font-semibold">Quick URL Ingestion</h3>
            <p className="text-sm text-gray-600">Ingest a specific Confluence page by URL (including all attachments and Lucidchart diagrams)</p>
          </CardHeader>
          <CardContent className="space-y-4 bg-white">
            <div className="space-y-2 bg-white">
              <label className="text-sm font-medium">Confluence Page URL</label>
              <div className="flex space-x-2">
                <Input
                  type="url"
                  placeholder="https://your-domain.atlassian.net/wiki/spaces/SPACE/pages/123456/Page+Title"
                  value={confluenceUrl}
                  onChange={(e) => setConfluenceUrl(e.target.value)}
                  className="flex-1"
                />
                <Button 
                  onClick={ingestConfluenceUrl}
                  disabled={urlIngestionLoading || !confluenceUrl.trim()}
                  className="bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {urlIngestionLoading ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                      Ingesting...
                    </>
                  ) : (
                    'Ingest Page'
                  )}
                </Button>
              </div>
              <p className="text-xs text-gray-500">
                Supports any Confluence page URL. Will automatically extract page content, attachments, and Lucidchart diagrams.
              </p>
            </div>

            {urlIngestionResult && (
              <div className={`p-3 rounded-md ${urlIngestionResult.success ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
                <div className={`text-sm ${urlIngestionResult.success ? 'text-green-800' : 'text-red-800'}`}>
                  {urlIngestionResult.message}
                  {urlIngestionResult.pageTitle && (
                    <div className="font-medium mt-1">Page: {urlIngestionResult.pageTitle}</div>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Info Section */}
      <Card className="bg-white">
        <CardHeader className="bg-white">
          <CardTitle className="flex items-center space-x-2">
            <AlertCircle className="h-5 w-5 text-blue-600" />
            <span>Sync Information</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="bg-white">
          <div className="space-y-2 text-sm text-gray-600">
            <p>• Syncing may take several minutes depending on the amount of content</p>
            <p>• Jira sync includes all issues, comments, and metadata from the selected project</p>
            <p>• Confluence sync includes all pages and their content from the selected space</p>
            <p>• Synced content is automatically embedded and stored in the RAG database</p>
            <p>• You can sync multiple projects/spaces to build a comprehensive knowledge base</p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
} 