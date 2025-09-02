"use client";

import type React from "react";

import { useState, useRef, useEffect } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import {
  MessageSquare,
  Send,
  Bot,
  User,
  Loader2,
  FileText,
  ArrowRight,
  CheckCircle,
  Paperclip,
  X,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { ProjectSelector } from "@/components/project-selector";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  stories?: any[];
  isStoryGeneration?: boolean;
  image?: string;
  attachment?: {
    name: string;
    type: "image" | "document";
    content: string; // Base64 for images, text content for documents
  };
}

interface AttachedFile {
  name: string;
  type: "image" | "document";
  content: string; // Base64 for images, text content for documents
}

interface ChatInterfaceProps {
  onStoriesGenerated?: (stories: any[]) => void;
}

function extractAcceptanceCriteria(description: string) {
  const match = description.match(/Acceptance Criteria:([\s\S]*)/i);
  if (!match) return [];
  // Split by bullet points, dashes, or newlines
  return match[1]
    .split(/\n|•|\-/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^Acceptance Criteria/i.test(s));
}

function cleanText(text: string) {
  return text.replace(/\*\*|#+/g, "").trim();
}

function parseEpicsAndStories(text: string) {
  // Normalize newlines and trim whitespace
  text = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n{2,}/g, "\n\n")
    .trim();
  function cleanText(text: string) {
    return text.replace(/\*\*|#+/g, "").trim();
  }
  const epicRegex =
    /(?:^|\n+)EPIC[\s:]*([\s\S]*?)(?=(?:\n+EPIC|\n+USER STORY|$))/gi;
  const userStoryRegex =
    /(?:^|\n+)USER STORY[\s:]*([\s\S]*?)(?=(?:\n+USER STORY|\n+EPIC|$))/gi;
  const epics = [];
  let match;
  while ((match = epicRegex.exec(text))) {
    let block = match[1].trim();
    // Handle single-line format: 'EPIC <title> Description: <desc>'
    let singleLineMatch = block.match(
      /^(.*?)\s+Description:\s*([\s\S]*?)(?=Key Features:|$)/i
    );
    let title = "";
    let description = "";
    let keyFeatures: { name: string; description: string }[] = [];
    if (singleLineMatch) {
      title = cleanText(singleLineMatch[1]);
      description = cleanText(singleLineMatch[2]);
      // Remove the matched part from block for key features parsing
      block = block.replace(singleLineMatch[0], "").trim();
    } else {
      // Extract Title (first non-empty line)
      const lines = block
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      title = lines.length > 0 ? cleanText(lines[0]) : "Epic";
      // Prefer explicit Description: label if present
      const descriptionMatch = block.match(
        /Description:[\s\S]*?(?=(Key Features|USER STORY|EPIC|$))/i
      );
      if (descriptionMatch) {
        description = cleanText(
          descriptionMatch[0].replace(/Description:/i, "")
        );
        block = block.replace(descriptionMatch[0], "").trim();
      } else {
        // Otherwise, use all lines after the title up to Key Features (or end)
        let descLines = lines.slice(1); // everything after the title
        description = descLines.join(" ").trim();
        // Remove those lines from block for key features parsing
        block = "";
      }
    }
    // Skip 'This' as a description
    if (description === "This") description = "";
    // Always extract key features from the remaining block
    let keyFeaturesMatch = block.match(
      /Key Features:[\s\S]*?(?=(Description:|USER STORY|EPIC|$))/i
    );
    if (keyFeaturesMatch) {
      const keyFeaturesBlock = keyFeaturesMatch[0]
        .replace(/Key Features:/i, "")
        .trim();
      keyFeatures = keyFeaturesBlock
        .split("\n")
        .map((line: string) => {
          const cleaned = cleanText(line.replace(/^- /, ""));
          if (!cleaned) return null;
          // Match 'Feature: <name> Description: <desc>'
          const featureDescMatch = cleaned.match(
            /Feature:\s*(.*?)\s*Description:\s*(.*)/i
          );
          if (featureDescMatch) {
            return {
              name: featureDescMatch[1].trim(),
              description: featureDescMatch[2].trim(),
            };
          }
          // Match '<name>: <desc>'
          const colonIdx = cleaned.indexOf(":");
          if (colonIdx > 0) {
            return {
              name: cleaned.slice(0, colonIdx).trim(),
              description: cleaned.slice(colonIdx + 1).trim(),
            };
          }
          return null;
        })
        .filter(
          (f: any): f is { name: string; description: string } =>
            f && f.name.length > 0
        );
    }
    epics.push({ type: "epic", title, description, keyFeatures });
  }

  const stories: any[] = [];
  while ((match = userStoryRegex.exec(text))) {
    let block = match[1].trim();
    // Extract lines
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    let title = "";
    let description = "";

    // Look for explicit title line first (not starting with "As a")
    const titleLine = lines.find(
      (l) =>
        l &&
        !/^As a /i.test(l) &&
        !/^Description:/i.test(l) &&
        !/^Acceptance/i.test(l) &&
        !/^Priority:/i.test(l) &&
        !/^Story Points:/i.test(l)
    );

    // Find the "As a..." description line
    const asALine = lines.find((l) => /^As a /i.test(l));

    if (titleLine) {
      title = cleanText(titleLine);
      description = asALine || lines.slice(1).join(" ");
    } else if (asALine) {
      // Fallback: try to extract a short title from the 'As a...' line
      const goalMatch = asALine.match(/I want to ([^.]+)/i);
      if (goalMatch && goalMatch[1]) {
        // Use the main action/goal as the title, capitalized
        title =
          goalMatch[1].charAt(0).toUpperCase() + goalMatch[1].slice(1).trim();
      } else {
        title = "User Story";
      }
      description = asALine;
    } else {
      // Fallback to original logic
      title = lines[0] || "User Story";
      description = lines.slice(1).join(" ");
    }
    // Only add if title or description is non-empty
    if (title || description) {
      let acceptanceCriteria: string[] = [];
      const acMatch = block.match(
        /Acceptance Criteria:([\s\S]*?)(Priority:|Story Points:|$)/i
      );
      if (acMatch) {
        acceptanceCriteria = acMatch[1]
          .split("\n")
          .map((line) => cleanText(line.replace(/^- /, "")))
          .filter(
            (line) => line.length > 0 && !/^Acceptance Criteria:/i.test(line)
          );
      }
      const priorityMatch = block.match(/Priority:\s*(.*?)(Story Points:|$)/i);
      const priority = priorityMatch ? cleanText(priorityMatch[1]) : "";
      const spMatch = block.match(/Story Points:\s*(\d+)/i);
      const storyPoints = spMatch ? cleanText(spMatch[1]) : "";
      stories.push({
        type: "story",
        title,
        description,
        acceptanceCriteria,
        priority,
        storyPoints,
      });
    }
  }
  // Debug log
  console.log(
    `parseEpicsAndStories: Found ${epics.length} epics and ${stories.length} user stories.`
  );
  return { epics, stories };
}

function formatAIResponse(text: string) {
  // Format the plain text response to have better structure for ReactMarkdown
  return (
    text
      // Make EPIC and USER STORY headers into markdown headers
      .replace(/^(EPIC|USER STORY)\s*/gim, "\n# $1\n\n")
      // Make Description, Key Features, etc. into subheaders
      .replace(
        /^(Description:|Key Features:|Acceptance Criteria:|Priority:|Story Points:)/gim,
        "\n## $1\n"
      )
      // Add proper line breaks around sections
      .replace(/(\w+:)\s*([A-Z])/g, "$1\n$2")
      // Clean up multiple line breaks
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

function renderWithBold(text: string) {
  // Remove lines with only --- or #### or --- ####
  let cleaned = text.replace(/^\s*(---+|#{3,}|-+\s*#+.*)\s*$/gm, "").trim();

  // Add proper line breaks for better readability
  cleaned = cleaned
    // Add line breaks before EPIC and USER STORY headers
    .replace(/(EPIC|USER STORY)(?!\s*\n)/gi, "\n\n$1")
    // Add line breaks before Description:, Key Features:, Acceptance Criteria:
    .replace(
      /(Description:|Key Features:|Acceptance Criteria:|Priority:|Story Points:)/gi,
      "\n\n$1"
    )
    // Add line breaks after colons for better formatting
    .replace(/:\s*([A-Z])/g, ":\n$1")
    // Clean up multiple line breaks
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // Replace **text** with <strong>text</strong>
  cleaned = cleaned.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");

  // Make headers bold and add styling
  cleaned = cleaned
    .replace(
      /^(EPIC|USER STORY)\s*/gim,
      '<div class="text-xl font-bold text-purple-800 mt-4 mb-2 pb-1 border-b border-purple-200">📋 $1</div>'
    )
    .replace(
      /^(Description:|Key Features:|Acceptance Criteria:|Priority:|Story Points:)/gim,
      '<div class="font-bold text-gray-800 mt-3 mb-1">$1</div>'
    )
    // Convert line breaks to HTML
    .replace(/\n/g, "<br/>");

  return { __html: cleaned };
}

// Add utility to parse user input for Jira/Confluence fetch requests
function parseFetchRequest(input: string) {
  // Jira: "show all open tickets in project ABC", "find tickets assigned to Alice in project ABC", "search tickets in project ABC for login bug"
  let m = input.match(/open tickets? in project (\w+)/i);
  if (m)
    return { type: "jira_project_issues", projectKey: m[1], status: "Open" };
  m = input.match(/tickets? assigned to ([\w\s]+) in project (\w+)/i);
  if (m)
    return {
      type: "jira_project_issues",
      projectKey: m[2],
      assignee: m[1].trim(),
    };
  m = input.match(/tickets? in project (\w+) for (.+)/i);
  if (m)
    return {
      type: "jira_project_issues",
      projectKey: m[1],
      summary: m[2].trim(),
    };
  // Existing patterns
  m = input.match(/tickets? in project (\w+)/i);
  if (m) return { type: "jira_project_issues", projectKey: m[1] };
  m = input.match(/ticket ([A-Z]+-\d+)/i);
  if (m) return { type: "jira_ticket", ticketId: m[1] };
  // Confluence: "pages in space XYZ", "page (.+) in space XYZ", "search confluence space XYZ for API documentation"
  m = input.match(/pages? in (?:confluence )?space (\w+)/i);
  if (m) return { type: "confluence_space_pages", spaceKey: m[1] };
  m = input.match(/page ([^\n]+) in space (\w+)/i);
  if (m)
    return { type: "confluence_page", pageTitle: m[1].trim(), spaceKey: m[2] };
  m = input.match(/search confluence space (\w+) for (.+)/i);
  if (m)
    return { type: "confluence_search", spaceKey: m[1], keyword: m[2].trim() };
  return null;
}

export function ChatInterfaceTSG({ onStoriesGenerated }: ChatInterfaceProps) {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "1",
      role: "assistant",
      content:
        "Hello! I'm your QA Assist AI for generating test scripts in your desired framework. I can help you with questions about test script generation, quality assurance, and best practices in testing. You can also provide your user stories, and I'll assist you in creating comprehensive test coverage from them. How can I assist you today?",
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [attachedFile, setAttachedFile] = useState<AttachedFile | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [publishingStories, setPublishingStories] = useState<string | null>(
    null
  );
  const { toast } = useToast();
  const [selectedProject, setSelectedProject] = useState<string | null>(null);
  const [storyDialogOpen, setStoryDialogOpen] = useState<string | null>(null);
  const [editableStories, setEditableStories] = useState<any[]>([]);
  const [selectedStories, setSelectedStories] = useState<number[]>([]);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState("en-US");
  const recognitionRef = useRef<any>(null);
  // Remove ragEnabled state

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      ("webkitSpeechRecognition" in window || "SpeechRecognition" in window)
    ) {
      const SpeechRecognition =
        (window as any).SpeechRecognition ||
        (window as any).webkitSpeechRecognition;
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = true;
      recognitionRef.current.lang = selectedLanguage;
      recognitionRef.current.onstart = function () {
        setIsRecording(true);
      };
      recognitionRef.current.onresult = function (event: any) {
        let finalTranscript = "";
        let interimTranscript = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += transcript;
          } else {
            interimTranscript += transcript;
          }
        }
        setInput(finalTranscript || interimTranscript);
      };
      recognitionRef.current.onerror = function (event: any) {
        setIsRecording(false);
      };
      recognitionRef.current.onend = function () {
        setIsRecording(false);
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLanguage]);

  function startSTT() {
    if (recognitionRef.current && !isRecording) {
      recognitionRef.current.lang = selectedLanguage;
      recognitionRef.current.start();
    }
  }
  function stopSTT() {
    if (recognitionRef.current && isRecording) {
      recognitionRef.current.stop();
      setIsRecording(false);
    }
  }

  const detectStoryGenerationRequest = (message: string): boolean => {
    const keywords = [
      "generate user stories",
      "hi",
      "create user stories",
      "generate stories",
      "create stories",
      "generate epics",
      "create epics",
      "user story",
      "epic",
      "brd",
      "business requirements",
      "requirements document",
    ];

    const lowerMessage = message.toLowerCase();
    return (
      keywords.some((keyword) => lowerMessage.includes(keyword)) &&
      (lowerMessage.includes("generate") || lowerMessage.includes("create"))
    );
  };

  // Revert to original handleFileAttach for both images and documents
  const handleFileAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();

    if (file.type.startsWith("image/")) {
      reader.onloadend = () => {
        setAttachedFile({
          name: file.name,
          type: "image",
          content: reader.result as string,
        });
      };
      reader.readAsDataURL(file);
    } else if (file.type === "text/plain" || file.type === "text/markdown") {
      reader.onloadend = () => {
        setAttachedFile({
          name: file.name,
          type: "document",
          content: reader.result as string,
        });
      };
      reader.readAsText(file);
    } else {
      toast({
        title: "Unsupported File Type",
        description: `Files of type '${file.type}' are not currently supported for content analysis. You can still ask questions about it by name.`,
        variant: "destructive",
      });
      // Still "attach" it by name for context
      setAttachedFile({
        name: file.name,
        type: "document",
        content: `[File content for '${file.name}' is not available for preview.]`,
      });
    }
  };

  // New: handleDocumentOnlyAttach for any text document
  const handleDocumentOnlyAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Accept any text document format
    const allowedTypes = [
      "text/plain",
      "text/markdown",
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    const allowedExts = [".txt", ".md", ".pdf", ".doc", ".docx"];
    const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (!allowedTypes.includes(file.type) && !allowedExts.includes(ext)) {
      toast({
        title:
          "Only text documents (.txt, .md, .pdf, .doc, .docx) are allowed.",
        variant: "destructive",
      });
      return;
    }
    const reader = new FileReader();
    if (file.type === "application/pdf" || ext === ".pdf") {
      // For PDF, read as data URL (could be sent to backend for parsing)
      reader.onloadend = () => {
        setAttachedFile({
          name: file.name,
          type: "document",
          content: reader.result as string,
        });
      };
      reader.readAsDataURL(file);
    } else {
      reader.onloadend = () => {
        setAttachedFile({
          name: file.name,
          type: "document",
          content: reader.result as string,
        });
      };
      reader.readAsText(file);
    }
  };

  const sendMessage = async () => {
    if (!input.trim() && !attachedFile) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      content: input || `Attached: ${attachedFile?.name}`,
      timestamp: new Date(),
    };
    if (attachedFile) {
      userMessage.attachment = attachedFile;
    }

    setMessages((prev) => [...prev, userMessage]);
    const currentInput = input || `Attached: ${attachedFile?.name}`;
    const currentFile = attachedFile;
    setInput("");
    setAttachedFile(null);
    setIsLoading(true);

    try {
      // Remove all RAG logic from sendMessage
      // Check for Jira/Confluence fetch request
      const fetchReq = parseFetchRequest(currentInput);
      if (fetchReq) {
        let response,
          data,
          content = "";
        if (fetchReq.type === "jira_project_issues") {
          let url = `/api/get-jira-issues?projectKey=${fetchReq.projectKey}`;
          if (fetchReq.status)
            url += `&status=${encodeURIComponent(fetchReq.status)}`;
          if (fetchReq.assignee)
            url += `&assignee=${encodeURIComponent(fetchReq.assignee)}`;
          if (fetchReq.summary)
            url += `&summary=${encodeURIComponent(fetchReq.summary)}`;
          response = await fetch(url);
          data = await response.json();
          if (data.success && data.issues.length) {
            // No numbering, use a horizontal rule for partition between tickets
            const ticketList = data.issues
              .map((i: any) => {
                let description = "";
                if (
                  i.fields.description &&
                  Array.isArray(i.fields.description.content)
                ) {
                  description = i.fields.description.content
                    .map((c: any) =>
                      c.content?.map((t: any) => t.text).join(" ")
                    )
                    .join(" ");
                } else if (typeof i.fields.description === "string") {
                  description = i.fields.description;
                }
                return `**Key:** ${i.key}\n\n**Summary:** ${
                  i.fields.summary || ""
                }\n\n**Status:** ${
                  i.fields.status?.name || ""
                }\n\n**Assignee:** ${
                  i.fields.assignee?.displayName || "Unassigned"
                }\n\n**Description:** ${description}\n\n---\n\n`;
              })
              .join("");
            content = `Jira tickets in project ${fetchReq.projectKey}:\n\n${ticketList}`;
          } else {
            content = `No tickets found for project ${fetchReq.projectKey}.`;
          }
        } else if (fetchReq.type === "confluence_search") {
          const keywordParam = fetchReq.keyword
            ? `&keyword=${encodeURIComponent(fetchReq.keyword)}`
            : "";
          const url = `/api/rag/ingest?spaceKey=${fetchReq.spaceKey}${keywordParam}`;
          response = await fetch(url);
          data = await response.json();
          if (data.success && data.pages.length) {
            content =
              `Confluence search results for '${fetchReq.keyword}' in space ${fetchReq.spaceKey}:\n` +
              data.pages
                .map((p: any) => `- [${p.title}](${p.url}): ${p.snippet}`)
                .join("\n");
          } else {
            content = `No Confluence pages found for '${fetchReq.keyword}' in space ${fetchReq.spaceKey}.`;
          }
        }
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          role: "assistant",
          content,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
        setIsLoading(false);
        return;
      }
      // Check if this is a story generation request
      const isStoryRequest = detectStoryGenerationRequest(currentInput);
      const endpoint = isStoryRequest
        ? "/api/generate-stories-from-chat"
        : "/api/chat";
      const history = isStoryRequest
        ? { conversationHistory: messages }
        : { history: messages };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: currentInput,
          ...history,
          attachment: currentFile,
        }),
      });

      if (!response.ok) {
        throw new Error(`Failed to get response from ${endpoint}`);
      }

      const data = await response.json();

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: data.response,
        timestamp: new Date(),
        stories: data.stories,
        isStoryGeneration: isStoryRequest,
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (error) {
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: "Sorry, I encountered an error. Please try again.",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendToStoryManager = (stories: any[]) => {
    if (onStoriesGenerated) {
      onStoriesGenerated(stories);
      toast({
        title: "Stories sent to Story Manager",
        description: `${stories.length} stories have been added to the Stories tab.`,
      });
    }
  };

  const handlePublishToJira = async (stories: any[], messageId: string) => {
    setPublishingStories(messageId);
    try {
      const response = await fetch("/api/publish-to-jira", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          stories: stories,
          projectKey: selectedProject,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.details || "Failed to publish stories");
      }

      const data = await response.json();

      toast({
        title: "Stories published to Jira!",
        description:
          data.message ||
          `${data.publishedCount} stories have been published to your Jira backlog.`,
        className: "bg-white",
      });

      // Add a success message to the chat
      const successMessage: Message = {
        id: (Date.now() + 2).toString(),
        role: "assistant",
        content: `✅ Successfully published ${data.publishedCount} out of ${data.totalStories} stories to your Jira backlog! You can view them in your Jira project.`,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, successMessage]);
    } catch (error) {
      console.error("Publish error:", error);
      toast({
        title: "Error publishing to Jira",
        description:
          error instanceof Error
            ? error.message
            : "Failed to publish stories. Please try again.",
        variant: "destructive",
      });

      // Add an error message to the chat
      const errorMessage: Message = {
        id: (Date.now() + 2).toString(),
        role: "assistant",
        content: `❌ There was an issue publishing some stories to Jira. This might be due to field configuration in your Jira project. You can try using the "Send to Story Manager" option to review and publish stories individually.`,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setPublishingStories(null);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
    // Allow Shift+Enter for new line (default behavior)
  };

  // Auto-resize textarea based on content
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height =
        Math.min(textareaRef.current.scrollHeight, 120) + "px";
    }
  }, [input]);

  const StoryCard = ({ story }: { story: any }) => (
    <div className="bg-white border rounded-lg p-3 mb-2">
      <div className="flex items-center space-x-2 mb-2">
        <Badge variant={story.type === "epic" ? "default" : "secondary"}>
          {story.type.toUpperCase()}
        </Badge>
        <Badge
          variant="outline"
          className={
            story.priority === "High"
              ? "border-red-200 text-red-700"
              : story.priority === "Medium"
              ? "border-yellow-200 text-yellow-700"
              : "border-green-200 text-green-700"
          }
        >
          {story.priority}
        </Badge>
        {story.storyPoints && (
          <Badge variant="outline">{story.storyPoints} pts</Badge>
        )}
      </div>
      <h4 className="font-medium text-sm mb-1">{story.title}</h4>
      <p className="text-xs text-gray-600 mb-2">{story.description}</p>
      {story.acceptanceCriteria &&
        story.acceptanceCriteria.filter(
          (c: string) => c && c.trim() !== "" && c.trim() !== "**"
        ).length > 0 && (
          <>
            <div className="font-semibold text-gray-800 mb-1 mt-2">
              Acceptance Criteria:
            </div>
            <ul className="list-disc ml-5 text-gray-700">
              {story.acceptanceCriteria
                .filter(
                  (c: string) => c && c.trim() !== "" && c.trim() !== "**"
                )
                .map((c: string, i: number) => (
                  <li key={i} dangerouslySetInnerHTML={renderWithBold(c)} />
                ))}
            </ul>
          </>
        )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* <ProjectSelector selectedProject={selectedProject} onProjectSelect={setSelectedProject} /> */}

      <Card className="h-[500px] flex flex-col bg-white">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center space-x-2 text-lg">
            <MessageSquare className="h-5 w-5" />
            <span>AI Test Script Generation Assistant</span>
          </CardTitle>
          <CardDescription className="text-sm">
            Ask questions, paste test case steps and specify framework for
            generating test scripts.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex-1 flex flex-col p-4 space-y-3 overflow-hidden">
          <div className="flex-1 min-h-0 bg-gray-50 rounded-lg p-3">
            <ScrollArea className="h-full">
              <div className="space-y-4 pr-4">
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`flex items-start space-x-3 ${
                      message.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    {message.role === "assistant" && (
                      <div className="bg-blue-100 p-2 rounded-full flex-shrink-0 shadow-sm">
                        <Bot className="h-4 w-4 text-blue-600" />
                      </div>
                    )}
                    <div
                      className={`max-w-[85%] ${
                        message.role === "user"
                          ? "bg-blue-600 text-white"
                          : "bg-gray-100 text-gray-900"
                      } p-3 rounded-2xl shadow-sm`}
                    >
                      {message.attachment &&
                        typeof message.attachment === "object" && (
                          <div className="mt-2 mb-2">
                            {message.attachment?.type === "image" ? (
                              <img
                                src={message.attachment?.content}
                                alt={message.attachment?.name}
                                className="max-w-xs rounded-md mb-2 max-h-48"
                              />
                            ) : (
                              <div className="flex items-center space-x-2">
                                <FileText className="h-6 w-6 text-gray-600" />
                                <span className="text-sm text-gray-700">
                                  {message.attachment?.name}
                                </span>
                                {[".txt", ".md"].some((ext) =>
                                  message.attachment?.name?.endsWith(ext)
                                ) && (
                                  <span className="text-xs text-gray-500 ml-2">
                                    {message.attachment?.content?.slice(0, 100)}
                                    ...
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      <div className="text-sm mb-2 prose prose-sm max-w-none">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{
                            p: ({ children }) => (
                              <p className="mb-2 last:mb-0">{children}</p>
                            ),
                            h1: ({ children }) => (
                              <h1 className="text-lg font-bold mb-2">
                                {children}
                              </h1>
                            ),
                            h2: ({ children }) => (
                              <h2 className="text-base font-bold mb-2">
                                {children}
                              </h2>
                            ),
                            h3: ({ children }) => (
                              <h3 className="text-sm font-bold mb-1">
                                {children}
                              </h3>
                            ),
                            ul: ({ children }) => (
                              <ul className="list-disc list-outside ml-4 mb-2 space-y-1">
                                {children}
                              </ul>
                            ),
                            ol: ({ children }) => (
                              <ol className="list-decimal list-outside ml-4 mb-2 space-y-1">
                                {children}
                              </ol>
                            ),
                            li: ({ children }) => (
                              <li className="text-sm leading-relaxed">
                                {children}
                              </li>
                            ),
                            strong: ({ children }) => (
                              <strong className="font-semibold">
                                {children}
                              </strong>
                            ),
                            em: ({ children }) => (
                              <em className="italic">{children}</em>
                            ),
                            code: ({ children }) => (
                              <code className="bg-gray-200 px-1 py-0.5 rounded text-xs font-mono">
                                {children}
                              </code>
                            ),
                            pre: ({ children }) => (
                              <pre className="bg-gray-100 p-2 rounded text-xs overflow-x-auto mb-2">
                                {children}
                              </pre>
                            ),
                            blockquote: ({ children }) => (
                              <blockquote className="border-l-4 border-gray-300 pl-2 italic mb-2">
                                {children}
                              </blockquote>
                            ),
                          }}
                        >
                          {formatAIResponse(message.content)}
                        </ReactMarkdown>
                      </div>

                      {message.stories && message.stories.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-gray-200 bg-blue-50 rounded-lg p-3">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center space-x-2">
                              <FileText className="h-4 w-4 text-blue-600" />
                              <span className="text-sm font-medium text-gray-700">
                                Generated {message.stories.length} stories
                              </span>
                            </div>
                            <Button
                              size="sm"
                              className="bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
                              onClick={() => {
                                setStoryDialogOpen(message.id);
                                const parsed = parseEpicsAndStories(
                                  message.content
                                );
                                console.log("PARSED EPICS:", parsed.epics);
                                console.log("PARSED STORIES:", parsed.stories);
                                console.log("RAW CONTENT:", message.content);
                                setEditableStories([
                                  ...parsed.epics,
                                  ...parsed.stories,
                                ]);
                                setSelectedStories([
                                  ...Array(
                                    parsed.epics.length + parsed.stories.length
                                  ).keys(),
                                ]);
                                setEditingIndex(null);
                              }}
                            >
                              <FileText className="h-4 w-4 mr-2" />
                              View & Publish
                            </Button>
                          </div>
                        </div>
                      )}

                      {message.role === "assistant" &&
                        (message.isStoryGeneration ||
                          (message.stories && message.stories.length > 0)) && (
                          <div className="mt-2 flex justify-end">
                            <Button
                              size="sm"
                              className="bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
                              onClick={() => {
                                setStoryDialogOpen(message.id);
                                const parsed = parseEpicsAndStories(
                                  message.content
                                );
                                console.log("PARSED EPICS:", parsed.epics);
                                console.log("PARSED STORIES:", parsed.stories);
                                console.log("RAW CONTENT:", message.content);
                                setEditableStories([
                                  ...parsed.epics,
                                  ...parsed.stories,
                                ]);
                                setSelectedStories([
                                  ...Array(
                                    parsed.epics.length + parsed.stories.length
                                  ).keys(),
                                ]);
                                setEditingIndex(null);
                              }}
                            >
                              <FileText className="h-4 w-4 mr-2" />
                              View & Publish
                            </Button>
                          </div>
                        )}

                      <p
                        suppressHydrationWarning
                        className={`text-xs mt-2 ${
                          message.role === "user"
                            ? "text-blue-100"
                            : "text-gray-500"
                        }`}
                      >
                        {message.timestamp.toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                    {message.role === "user" && (
                      <div className="bg-gray-100 p-2 rounded-full flex-shrink-0 shadow-sm">
                        <User className="h-4 w-4 text-gray-600" />
                      </div>
                    )}
                  </div>
                ))}
                {isLoading && (
                  <div className="flex items-start space-x-3">
                    <div className="bg-blue-100 p-2 rounded-full flex-shrink-0">
                      <Bot className="h-4 w-4 text-blue-600" />
                    </div>
                    <div className="bg-gray-100 p-3 rounded-2xl shadow-sm">
                      <div className="flex items-center space-x-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span className="text-sm text-gray-600">
                          {detectStoryGenerationRequest(input)
                            ? "Generating stories..."
                            : "Thinking..."}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>

          {attachedFile && (
            <div className="relative p-2 border-t border-gray-200">
              <div className="flex items-center space-x-2 p-2 bg-gray-100 rounded-lg">
                {attachedFile.type === "image" ? (
                  <img
                    src={attachedFile.content}
                    alt="Preview"
                    className="max-h-24 rounded-md"
                  />
                ) : (
                  <div className="flex items-center space-x-2">
                    <FileText className="h-6 w-6 text-gray-600" />
                    <span className="text-sm text-gray-700">
                      {attachedFile.name}
                    </span>
                  </div>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="absolute top-1 right-1 h-6 w-6 rounded-full bg-gray-900/50 hover:bg-gray-900/75"
                onClick={() => setAttachedFile(null)}
              >
                <X className="h-4 w-4 text-white" />
              </Button>
            </div>
          )}

          <div className="flex space-x-2 pt-2 border-t border-gray-200 bg-white">
            {/* Single Attach Button for both images and documents */}
            {/* <label htmlFor="file-upload" className="cursor-pointer px-2">
              <Paperclip className="h-5 w-5 text-gray-400" />
              <input
                id="file-upload"
                type="file"
                style={{ display: "none" }}
                onChange={handleFileAttach}
              />
            </label> */}
            {/* Mic Button */}
            {/* <button
              type="button"
              onClick={isRecording ? stopSTT : startSTT}
              className={`px-2 py-1 ml-2 rounded ${
                isRecording
                  ? "bg-red-100 text-red-700"
                  : "bg-blue-100 text-blue-700"
              }`}
              title={isRecording ? "Stop Recording" : "Start Recording"}
            >
              {isRecording ? "⏹️" : "🎤"}
            </button> */}
            <textarea
              ref={textareaRef}
              className="flex-1 border-none outline-none px-3 py-2 text-sm bg-transparent resize-none min-h-[40px] max-h-[120px] overflow-y-auto"
              placeholder="Paste your user story... (Shift+Enter for new line)"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyPress}
              rows={1}
              style={{
                minHeight: "40px",
                maxHeight: "120px",
                resize: "none",
              }}
            />
            <Button
              onClick={sendMessage}
              disabled={(!input.trim() && !attachedFile) || isLoading}
              className="flex-shrink-0"
              size="sm"
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={!!storyDialogOpen}
        onOpenChange={(open) => {
          if (!open) setStoryDialogOpen(null);
        }}
      >
        <DialogContent className="bg-white max-w-6xl w-full max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>Edit & Publish Stories</DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto max-h-[60vh] px-4 py-2 space-y-6">
            {/* Epics Section */}
            {editableStories
              .map((story, idx) => ({ story, idx }))
              .filter(({ story }) => story.type === "epic")
              .map(({ story, idx }) => (
                <div
                  key={`epic-${idx}`}
                  className="rounded-lg p-4 shadow bg-purple-50 border border-purple-300 mb-4"
                >
                  <div className="flex items-center mb-2">
                    <Checkbox
                      checked={selectedStories.includes(idx)}
                      onCheckedChange={(checked) => {
                        if (checked) setSelectedStories((sel) => [...sel, idx]);
                        else
                          setSelectedStories((sel) =>
                            sel.filter((i) => i !== idx)
                          );
                      }}
                      className="mr-2"
                    />
                    <span className="font-bold text-purple-800 text-lg">
                      EPIC
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="ml-auto"
                      onClick={() => {
                        if (editingIndex === idx) {
                          setEditingIndex(null); // Save: exit edit mode, changes are already in state
                        } else {
                          setEditingIndex(idx); // Enter edit mode
                        }
                      }}
                    >
                      {editingIndex === idx ? "Save" : "Edit"}
                    </Button>
                  </div>
                  {editingIndex === idx ? (
                    <div className="space-y-2 w-full">
                      <Input
                        className="font-bold text-xl"
                        value={story.title}
                        onChange={(e) => {
                          const newStories = [...editableStories];
                          newStories[idx].title = e.target.value;
                          setEditableStories(newStories);
                        }}
                      />
                      <Textarea
                        className="text-gray-700"
                        value={story.description}
                        onChange={(e) => {
                          const newStories = [...editableStories];
                          newStories[idx].description = e.target.value;
                          setEditableStories(newStories);
                        }}
                      />
                      {/* Key Features Edit */}
                      <div>
                        <div className="font-semibold text-gray-800 mb-1 mt-2">
                          Key Features:
                        </div>
                        {Array.isArray(story.keyFeatures) &&
                          story.keyFeatures.map((feature: any, fIdx: any) => (
                            <div key={fIdx} className="flex space-x-2 mb-2">
                              <Input
                                className="w-1/3"
                                placeholder="Feature Name"
                                value={feature.name}
                                onChange={(e) => {
                                  const newStories = [...editableStories];
                                  newStories[idx].keyFeatures[fIdx].name =
                                    e.target.value;
                                  setEditableStories(newStories);
                                }}
                              />
                              <Input
                                className="w-2/3"
                                placeholder="Feature Description"
                                value={feature.description}
                                onChange={(e) => {
                                  const newStories = [...editableStories];
                                  newStories[idx].keyFeatures[
                                    fIdx
                                  ].description = e.target.value;
                                  setEditableStories(newStories);
                                }}
                              />
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  const newStories = [...editableStories];
                                  newStories[idx].keyFeatures.splice(fIdx, 1);
                                  setEditableStories(newStories);
                                }}
                              >
                                Remove
                              </Button>
                            </div>
                          ))}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const newStories = [...editableStories];
                            newStories[idx].keyFeatures = [
                              ...(newStories[idx].keyFeatures || []),
                              { name: "", description: "" },
                            ];
                            setEditableStories(newStories);
                          }}
                        >
                          Add Feature
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="font-bold text-purple-800 text-xl mb-3 pb-2 border-b border-purple-200">
                        📋 EPIC
                      </div>

                      <div className="mb-4">
                        <div className="font-bold text-gray-800 text-lg">
                          Title:
                        </div>
                        <div className="ml-2 text-lg text-gray-700 font-semibold">
                          {story.title}
                        </div>
                      </div>

                      <div className="mb-4">
                        <div className="font-bold text-gray-800">
                          Description:
                        </div>
                        <div className="ml-2 text-gray-700 leading-relaxed mt-1">
                          {story.description}
                        </div>
                      </div>

                      {/* Key Features View */}
                      {Array.isArray(story.keyFeatures) &&
                        story.keyFeatures.length > 0 && (
                          <div className="mt-4">
                            <div className="font-bold text-gray-800 mb-3">
                              Key Features:
                            </div>
                            <ul className="space-y-3 ml-4">
                              {story.keyFeatures.map((feature: any, i: any) => (
                                <li
                                  key={i}
                                  className="border-l-4 border-purple-300 pl-4 py-2 bg-purple-50 rounded-r"
                                >
                                  <div>
                                    <strong className="text-purple-800">
                                      {feature.name}:
                                    </strong>
                                    <span className="text-gray-700 ml-2">
                                      {feature.description}
                                    </span>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                    </>
                  )}
                </div>
              ))}
            {/* User Stories Section */}
            {editableStories
              .map((story, idx) => ({ story, idx }))
              .filter(({ story }) => story.type === "story")
              .map(({ story, idx }) => (
                <div
                  key={`story-${idx}`}
                  className="rounded-lg p-4 shadow bg-white border mb-4"
                >
                  <div className="flex items-center mb-2">
                    <Checkbox
                      checked={selectedStories.includes(idx)}
                      onCheckedChange={(checked) => {
                        if (checked) setSelectedStories((sel) => [...sel, idx]);
                        else
                          setSelectedStories((sel) =>
                            sel.filter((i) => i !== idx)
                          );
                      }}
                      className="mr-2"
                    />
                    <span className="font-bold text-blue-700 text-base">
                      User Story
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="ml-auto"
                      onClick={() => {
                        if (editingIndex === idx) {
                          setEditingIndex(null); // Save: exit edit mode, changes are already in state
                        } else {
                          setEditingIndex(idx); // Enter edit mode
                        }
                      }}
                    >
                      {editingIndex === idx ? "Save" : "Edit"}
                    </Button>
                  </div>
                  {editingIndex === idx ? (
                    <div className="space-y-2 w-full">
                      <Input
                        className="font-bold text-xl"
                        value={story.title}
                        onChange={(e) => {
                          const newStories = [...editableStories];
                          newStories[idx].title = e.target.value;
                          setEditableStories(newStories);
                        }}
                      />
                      <Textarea
                        className="text-gray-700"
                        value={story.description}
                        onChange={(e) => {
                          const newStories = [...editableStories];
                          newStories[idx].description = e.target.value;
                          setEditableStories(newStories);
                        }}
                      />
                      <Textarea
                        className="text-gray-700"
                        value={
                          Array.isArray(story.acceptanceCriteria)
                            ? story.acceptanceCriteria.join("\n")
                            : ""
                        }
                        onChange={(e) => {
                          const newStories = [...editableStories];
                          newStories[idx].acceptanceCriteria = e.target.value
                            .split("\n")
                            .map((c: string) => c.trim())
                            .filter((c: string) => c.length > 0);
                          setEditableStories(newStories);
                        }}
                      />
                      <div className="flex space-x-2">
                        <select
                          className="text-gray-700 w-1/2 border rounded p-2"
                          value={story.priority || ""}
                          onChange={(e) => {
                            const newStories = [...editableStories];
                            newStories[idx].priority = e.target.value;
                            setEditableStories(newStories);
                          }}
                        >
                          <option value="">Select Priority</option>
                          <option value="High">High</option>
                          <option value="Medium">Medium</option>
                          <option value="Low">Low</option>
                        </select>
                        <Input
                          className="text-gray-700 w-1/2"
                          placeholder="Story Points"
                          value={story.storyPoints || ""}
                          onChange={(e) => {
                            const newStories = [...editableStories];
                            newStories[idx].storyPoints = e.target.value;
                            setEditableStories(newStories);
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="font-bold text-blue-700 text-xl mb-3 pb-2 border-b border-blue-200">
                        📝 User Story
                      </div>

                      <div className="mb-4">
                        <div className="font-bold text-gray-800 text-lg">
                          Title:
                        </div>
                        <div className="ml-2 text-lg text-gray-700 font-semibold">
                          {story.title}
                        </div>
                      </div>

                      <div className="mb-4">
                        <div className="font-bold text-gray-800">
                          Description:
                        </div>
                        <div className="ml-2 text-gray-700 leading-relaxed mt-1 bg-blue-50 p-3 rounded italic">
                          {story.description}
                        </div>
                      </div>

                      {story.acceptanceCriteria &&
                        story.acceptanceCriteria.filter(
                          (c: string) => c && c.trim() !== ""
                        ).length > 0 && (
                          <div className="mb-4">
                            <div className="font-bold text-gray-800 mb-2">
                              Acceptance Criteria:
                            </div>
                            <ul className="space-y-2 ml-4">
                              {story.acceptanceCriteria
                                .filter((c: string) => c && c.trim() !== "")
                                .map((c: string, i: number) => (
                                  <li
                                    key={i}
                                    className="border-l-4 border-green-400 pl-3 py-1 bg-green-50 rounded-r"
                                  >
                                    <span className="text-gray-700">✓ {c}</span>
                                  </li>
                                ))}
                            </ul>
                          </div>
                        )}

                      <div className="flex space-x-6 mt-4 pt-3 border-t border-gray-200">
                        <div className="flex items-center space-x-2">
                          <span className="text-sm font-semibold text-gray-600">
                            Priority:
                          </span>
                          <span
                            className={`px-2 py-1 rounded text-xs font-medium ${
                              story.priority === "High"
                                ? "bg-red-100 text-red-800"
                                : story.priority === "Medium"
                                ? "bg-yellow-100 text-yellow-800"
                                : story.priority === "Low"
                                ? "bg-green-100 text-green-800"
                                : "bg-gray-100 text-gray-800"
                            }`}
                          >
                            {story.priority || "Not Set"}
                          </span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <span className="text-sm font-semibold text-gray-600">
                            Story Points:
                          </span>
                          <span className="px-2 py-1 bg-blue-100 text-blue-800 rounded text-xs font-medium">
                            {story.storyPoints || "Not Set"}
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ))}
          </div>

          <div className="flex justify-end pt-4 pb-2">
            <Button
              size="sm"
              className="bg-blue-600 hover:bg-blue-700"
              disabled={selectedStories.length === 0 || !!publishingStories}
              onClick={async () => {
                setPublishingStories(storyDialogOpen);
                try {
                  await handlePublishToJira(
                    selectedStories.map((idx) => editableStories[idx]),
                    storyDialogOpen!
                  );
                  setStoryDialogOpen(null);
                } finally {
                  setPublishingStories(null);
                }
              }}
            >
              <CheckCircle className="h-4 w-4 mr-2" />
              Publish Selected to Jira
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
