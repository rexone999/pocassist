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
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  MessageSquare,
  Send,
  Bot,
  User,
  Loader2,
  FileText,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Table } from "@/components/ui/table";
import { TestSteps } from "@/components/ui/test-steps";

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

// Utility to detect user story format
function isUserStory(text: string) {
  return (
    /^As a\b/i.test(text) ||
    /\bI want to\b/i.test(text) ||
    /\bSo that\b/i.test(text)
  );
}

// Utility to detect test case information format
function isTestCaseInfo(text: string) {
  return (
    /id\s*-\s*\w+/i.test(text) &&
    /title\s*-\s*.+/i.test(text) &&
    /description\s*-\s*.+/i.test(text) &&
    /input\s*-\s*.+/i.test(text) &&
    /expected_result\s*-\s*.+/i.test(text) &&
    /type\s*-\s*.+/i.test(text)
  );
}

// Utility to detect JIRA user story link
function isJiraStoryLink(text: string) {
  return /^https?:\/\/[a-zA-Z0-9.-]+\.atlassian\.net\/browse\/[A-Z][A-Z0-9]+-\d+/i.test(
    text.trim()
  );
}

// Utility to extract JIRA issue key from link
function extractJiraIssueKey(link: string) {
  // Accepts keys like SCRUM-2, PROJECT-123, etc.
  const match = link.match(/\/browse\/([A-Z][A-Z0-9]+-\d+)/i);
  return match ? match[1] : null;
}

// Helper to check if a string is a valid JSON array
function parseJsonArray(str: string): any[] | null {
  try {
    const arr = JSON.parse(str);
    return Array.isArray(arr) ? arr : null;
  } catch {
    return null;
  }
}

export function ChatInterfaceTCG({ onStoriesGenerated }: ChatInterfaceProps) {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "1",
      role: "assistant",
      content:
        "Hello! I'm your QA Assist AI. I can help you with test cases, test steps and test scripts generation in testing frameworks like Selenium, JUnit and Playwright. How can I assist you today?",
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [attachedFile, setAttachedFile] = useState<AttachedFile | null>(null);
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
    setInput("");
    setAttachedFile(null);
    setIsLoading(true);

    try {
      // If input is a JIRA user story link
      if (isJiraStoryLink(currentInput)) {
        // Call new API to extract user story and generate test cases
        const response = await fetch("/api/get-jira-story", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jiraLink: currentInput }),
        });
        if (!response.ok) throw new Error("Failed to process JIRA story link.");
        const data = await response.json();
        // Display result using Table component
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          role: "assistant",
          content: JSON.stringify(data.testCases, null, 2),
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
        setIsLoading(false);
        return;
      }

      // If input is test case information, trigger generate-test-steps
      if (isTestCaseInfo(currentInput)) {
        const response = await fetch("/api/generate-test-steps", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ testCaseInfo: currentInput }),
        });
        if (!response.ok) throw new Error("Failed to generate test steps");
        const data = await response.json();
        // Ensure we use the string value from { testSteps: string }
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          role: "assistant",
          content: data.testSteps,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
        setIsLoading(false);
        return;
      }

      // If input is user story, trigger generate-test-cases
      if (isUserStory(currentInput)) {
        const response = await fetch("/api/generate-test-cases", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userStory: currentInput }),
        });
        if (!response.ok) throw new Error("Failed to generate test cases");
        const data = await response.json();
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          role: "assistant",
          content: JSON.stringify(data.testCases, null, 2),
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
        setIsLoading(false);
        return;
      }

      // Invalid input
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content:
          "Please enter a valid user story or test case information in the required format.",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMessage]);
      setIsLoading(false);
      return;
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

  return (
    <div className="space-y-4">
      {/* <ProjectSelector selectedProject={selectedProject} onProjectSelect={setSelectedProject} /> */}

      <Card className="h-[500px] flex flex-col bg-white">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center space-x-2 text-lg">
            <MessageSquare className="h-5 w-5" />
            <span>AI Test Cases and Test Scripts Generation Assistant</span>
          </CardTitle>
          <CardDescription className="text-sm">
            Enter user story content (or) link, for generating test cases and
            test case information to generate test steps and test scripts.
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
                        {/* Render Table if message is a JSON array, else markdown or test steps */}
                        {(() => {
                          const jsonArray = parseJsonArray(message.content);
                          if (jsonArray) {
                            return (
                              <Table
                                data={jsonArray}
                                columnWidths={[
                                  "50",
                                  "200",
                                  "200",
                                  "200",
                                  "200",
                                  "50",
                                ]}
                              />
                            );
                          }
                          // If message.content looks like test steps markdown, use TestSteps component
                          if (
                            typeof message.content === "string" &&
                            message.content.startsWith("### Test Case:")
                          ) {
                            return <TestSteps content={message.content} />;
                          }
                          // Otherwise, fallback to markdown
                          return (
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
                              {message.content}
                            </ReactMarkdown>
                          );
                        })()}
                      </div>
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
                        <span className="text-sm text-gray-600"></span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>

          <div className="flex space-x-2 pt-2 border-t border-gray-200 bg-white">
            <textarea
              ref={textareaRef}
              className="flex-1 border-none outline-none px-3 py-2 text-sm bg-transparent resize-none min-h-[40px] max-h-[120px] overflow-y-auto"
              placeholder="Paste your user story (or) the link of user story... (Shift+Enter for new line)"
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
    </div>
  );
}
