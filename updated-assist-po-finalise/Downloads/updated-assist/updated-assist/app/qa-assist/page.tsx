"use client";

import { useState, useEffect } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MessageSquare, Zap, Settings } from "lucide-react";
import { ChatInterfaceTCG } from "@/components/chat-qa-tcg";
import { ChatInterfaceTSG } from "@/components/chat-qa-tsg";
import { JiraTestPanel } from "@/components/jira-test-panel";

export default function MainPage() {
  useEffect(() => {
    document.title = "QA Assist";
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
                <h1 className="text-xl font-bold text-gray-900">QA Assist</h1>
                <p className="text-sm text-gray-500">
                  AI-Powered Test Cases and Test Script Generation
                </p>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h2 className="text-3xl font-bold text-gray-900 mb-2">
            Transform User Stories into Test Cases and Test Scripts
          </h2>
          <p className="text-lg text-gray-600">
            Convert your user stories into comprehensive test cases and
            automation scripts in your peferred testing framework.
          </p>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="space-y-6"
        >
          <TabsList className="grid w-full grid-cols-2 bg-white shadow-sm rounded-lg border">
            <TabsTrigger
              value="chat"
              className="flex items-center space-x-2 border-r border-gray-200"
            >
              <MessageSquare className="h-4 w-4" />
              <span>Test Cases Generation</span>
            </TabsTrigger>
            <TabsTrigger
              value="test"
              className="flex items-center space-x-2 border-r border-gray-200"
            >
              <Settings className="h-4 w-4" />
              <span>Test JIRA Connection</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="chat" className="space-y-6">
            <ChatInterfaceTCG />
          </TabsContent>
          <TabsContent value="test" className="space-y-6">
            <div className="bg-white rounded-lg p-6">
              <JiraTestPanel />
            </div>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
