"use client";

import { useState, useEffect } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  MessageSquare,
  ExternalLink,
  Zap,
  CheckCircle,
  Settings,
} from "lucide-react";
import { ChatInterface } from "@/components/chat-interface";
import { JiraTestPanel } from "@/components/jira-test-panel";
import ConfluencePagesPage from "@/app/confluence-pages/page";
import SyncRAGPage from "@/app/sync-rag/page";

export default function MainPage() {
  useEffect(() => {
    document.title = "PO Assist";
  }, []);

  const [activeTab, setActiveTab] = useState("chat");

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      {/* Header */}
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-3">
              <div className="bg-blue-600 p-2 rounded-lg">
                <Zap className="h-6 w-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-gray-900">PO Assist</h1>
                <p className="text-sm text-gray-500">
                  AI-Powered Story Generation
                </p>
              </div>
            </div>
            <Badge
              variant="outline"
              className="bg-green-50 text-green-700 border-green-200"
            >
              <CheckCircle className="h-3 w-3 mr-1" />
              Jira Connected
            </Badge>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h2 className="text-3xl font-bold text-gray-900 mb-2">
            Transform Conversations into Actionable Stories
          </h2>
          <p className="text-lg text-gray-600">
            Use the AI chat to generate EPICs and user stories, then publish
            them directly to your Jira backlog.
          </p>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="space-y-6"
        >
          <TabsList className="grid w-full grid-cols-4 bg-white shadow-sm rounded-lg border">
            <TabsTrigger
              value="chat"
              className="flex items-center space-x-2 border-r border-gray-200"
            >
              <MessageSquare className="h-4 w-4" />
              <span>Chat</span>
            </TabsTrigger>
            <TabsTrigger
              value="test"
              className="flex items-center space-x-2 border-r border-gray-200"
            >
              <Settings className="h-4 w-4" />
              <span>Test</span>
            </TabsTrigger>
            <TabsTrigger
              value="confluence"
              className="flex items-center space-x-2 border-r border-gray-200"
            >
              <span>Confluence Pages</span>
            </TabsTrigger>
            <TabsTrigger
              value="knowledge"
              className="flex items-center space-x-2"
            >
              <span>Knowledge</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="chat" className="space-y-6">
            <ChatInterface />
          </TabsContent>

          <TabsContent value="test" className="space-y-6">
            <div className="bg-white rounded-lg p-6">
              <JiraTestPanel />
            </div>
          </TabsContent>

          <TabsContent value="confluence" className="space-y-6">
            <ConfluencePagesPage />
          </TabsContent>

          <TabsContent value="knowledge" className="space-y-6">
            <SyncRAGPage />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
