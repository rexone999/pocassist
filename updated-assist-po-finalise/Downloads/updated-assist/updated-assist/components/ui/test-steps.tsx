// import React from "react";
// import ReactMarkdown from "react-markdown";
// import remarkGfm from "remark-gfm";

// interface TestStepsProps {
//   content: string;
// }

// export const TestSteps: React.FC<TestStepsProps> = ({ content }) => {
//   if (!content || typeof content !== "string") return null;
//   return (
//     <div className="prose prose-sm max-w-none">
//       {content}
//       {/* <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown> */}
//     </div>
//   );
// };

import React, { useState } from "react";
import { Modal } from "@/components/ui/modal";

interface TestStepsProps {
  content: string;
}

export const TestSteps: React.FC<TestStepsProps> = ({ content }) => {
  // Split the content into sections based on the '###' delimiter
  const sections = content.split("###").map((section) => section.trim());

  const [script, setScript] = useState<string>("");
  const [loading, setLoading] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState<string>("");

  const handleDownload = () => {
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "test-steps.txt";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  };

  async function handleScriptGen(type: string) {
    setLoading(type);
    setScript("");
    setModalTitle(`${type} Automation Script`);
    const res = await fetch("/api/generate-test-scripts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ testSteps: content, scriptType: type }),
    });
    const data = await res.json();
    setScript(data.script || "");
    setLoading(null);
    setModalOpen(true);
  }

  return (
    <div className="font-sans">
      <div className="font-bold text-lg mb-2">TEST STEPS -</div>
      {sections.map((section, index) => {
        // Split each section into lines for further processing
        const lines = section
          .split("\n")
          .map((line) => line.trim())
          .filter((line) => line.length > 0);

        return (
          <div key={index} className="mb-4">
            {lines.map((line, lineIndex) => {
              // Check if the line starts with a number (for ordered list)
              if (/^\d+\./.test(line)) {
                return (
                  <div
                    key={lineIndex}
                    className="ml-5 font-semibold text-black-700"
                  >
                    {line}
                  </div>
                );
              }
              // Check if the line starts with a bullet point (for unordered list)
              else if (line.startsWith("-")) {
                return (
                  <div key={lineIndex} className="ml-10 text-gray-700">
                    {line}
                  </div>
                );
              }
              // For other lines, treat them as headings or normal text
              else {
                return (
                  <div key={lineIndex} className="font-bold text-gray-800">
                    {line}
                  </div>
                );
              }
            })}
          </div>
        );
      })}
      {/* Download and script generation buttons */}
      <div className="mt-6 flex gap-3">
        <button
          className="px-4 py-2 bg-gray-600 text-white rounded font-bold hover:bg-gray-700 transition"
          onClick={handleDownload}
        >
          Download Steps
        </button>
        <button
          className="px-4 py-2 bg-blue-600 text-white rounded font-bold hover:bg-blue-700 transition"
          onClick={() => handleScriptGen("Selenium")}
          disabled={!!loading}
        >
          {loading === "Selenium" ? "Generating..." : "Selenium Script"}
        </button>
        <button
          className="px-4 py-2 bg-green-600 text-white rounded font-bold hover:bg-green-700 transition"
          onClick={() => handleScriptGen("JUnit")}
          disabled={!!loading}
        >
          {loading === "JUnit" ? "Generating..." : "JUnit Script"}
        </button>
        <button
          className="px-4 py-2 bg-purple-600 text-white rounded font-bold hover:bg-purple-700 transition"
          onClick={() => handleScriptGen("PlayWright")}
          disabled={!!loading}
        >
          {loading === "PlayWright" ? "Generating..." : "PlayWright Script"}
        </button>
      </div>
      {/* Show generated script in modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={modalTitle}
      >
        <pre className="bg-gray-100 p-4 rounded text-xs overflow-x-auto whitespace-pre-wrap">
          {script}
        </pre>
      </Modal>
    </div>
  );
};
