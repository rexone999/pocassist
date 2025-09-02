"use client";
import Link from "next/link";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50">
      <h1 className="text-3xl font-bold text-blue-700 mb-6">
        Welcome to the Advance Assist Hub
      </h1>
      <p className="text-lg text-gray-600 mb-8 text-center">
        Choose an option below to get started with your tasks.
      </p>
      <main className="max-w-md w-full mx-auto p-6 space-y-4 bg-white rounded-lg shadow-lg">
        <Link
          href="/main"
          className="block w-full py-3 px-6 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-md transition duration-200 ease-in-out transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 text-center"
          passHref
        >
          PO Assist
        </Link>
        <Link
          href="/qa-assist"
          className="block w-full py-3 px-6 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-md transition duration-200 ease-in-out transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 text-center"
          passHref
        >
          QA Assist
        </Link>
      </main>
    </div>
  );
}
