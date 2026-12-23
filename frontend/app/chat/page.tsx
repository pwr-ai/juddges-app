"use client";

import React from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useChatContext } from "@/contexts/ChatContext";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState, useRef, useMemo, useCallback } from "react";
import logger from "@/lib/logger";
import { FileText } from "lucide-react";
import { ChatInterface, ChatInput, LoadingIndicator, PageContainer } from "@/lib/styles/components";
import { getExampleQuestions } from "@/lib/api";
import { motion, AnimatePresence } from "framer-motion";
import { Headline } from "@/components/editorial";

export default function ChatPage(): React.JSX.Element {
 const pageLogger = logger.child('ChatPage');
 const { user, loading: authLoading } = useAuth();
 const router = useRouter();
 const pathname = usePathname();
 const { chatId, messages, resetConversation, handleSendMessage, isLoading, stopGeneration, responseFormat, setResponseFormat } = useChatContext();

 const [inputValue, setInputValue] = useState("");
 const [exampleQuestions, setExampleQuestions] = useState<string[]>([]);
 const [isLoadingExamples, setIsLoadingExamples] = useState(true);
 const [isTransitioning, setIsTransitioning] = useState(false);
 const questionsSetRef = useRef(false);
 const isClearingRef = useRef(false);
 const isSendingMessageRef = useRef(false);
 const previousPathnameRef = useRef<string | null>(pathname);
 const hasLoggedNewChatRef = useRef(false);

 // Fallback questions if API fails
 const fallbackQuestions = useMemo(() => [
"Jakie są przesłanki odpowiedzialności kontraktowej za nienależyte wykonanie umowy?",
"Czy umowa o dzieło podlega obowiązkowi ubezpieczenia społecznego?",
"Kiedy sąd może zasądzić zadośćuczynienie za naruszenie dóbr osobistych?",
"Jakie znaczenie ma utrwalona linia orzecznicza w sprawach cywilnych?"
 ], []);

 // Log mount only once
 useEffect(() => {
 pageLogger.info('ChatPage mounted', {
 userId: user?.id,
 userEmail: user?.email,
 hasUser: !!user,
 authLoading,
 currentChatId: chatId,
 messageCount: messages.length
 });
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []); // Only run once on mount

 useEffect(() => {
 // Wait for auth to finish loading before checking
 if (authLoading) {
 return;
 }

 if (!user) {
 pageLogger.warn('User not authenticated, redirecting');
 router.push('/auth/login');
 return;
 }

 // FAST PATH: If we're on /chat and state is already clean, skip all checks
 if (pathname === '/chat' && !chatId && messages.length === 0 && !isClearingRef.current && !isSendingMessageRef.current) {
 previousPathnameRef.current = pathname;
 return; // Nothing to do, state is clean
 }

 // If we're on /chat (new chat page)
 if (pathname === '/chat') {
 // Check if we just navigated from a detail page (indicates reset was clicked)
 const cameFromDetailPage = previousPathnameRef.current?.startsWith('/chat/') && previousPathnameRef.current !== pathname;

 // CRITICAL: If we just came from a detail page, ALWAYS skip redirects and clear state
 // This prevents the redirect loop when clicking + button
 if (cameFromDetailPage) {
 pageLogger.info('Just navigated from detail page, preventing redirects', {
 previousPath: previousPathnameRef.current,
 chatId,
 messageCount: messages.length
 });
 isClearingRef.current = true;
 // Clear state if it exists
 if (chatId || messages.length > 0) {
 resetConversation();
 }
 previousPathnameRef.current = pathname;
 return; // CRITICAL: Don't redirect!
 }

 // If we're in the middle of clearing, skip all logic including redirects
 if (isClearingRef.current) {
 // Check if state is now clean
 if (!chatId && messages.length === 0) {
 isClearingRef.current = false;
 previousPathnameRef.current = pathname;
 pageLogger.info('State cleared, resetting flag');
 } else {
 pageLogger.info('Still clearing, waiting for state to clear', { chatId, messageCount: messages.length });
 }
 return; // CRITICAL: Don't redirect while clearing!
 }

 // If a chat was just created, redirect to chat detail page IMMEDIATELY
 // This happens when user sends a message and a chat is created
 // The AI response will stream on the detail page instead of here
 if (chatId && isSendingMessageRef.current && !isTransitioning) {
 // Reset the flag
 isSendingMessageRef.current = false;

 // Start transition animation
 setIsTransitioning(true);

 // Redirect immediately with animation
 router.replace(`/chat/${chatId}`);
 previousPathnameRef.current = pathname;
 // Reset transitioning state quickly
 setTimeout(() => setIsTransitioning(false), 250);

 return;
 }

 // CRITICAL: If there's a chatId or messages while on /chat page, we're clearing
 // BUT: Don't clear if we're currently sending a message (isSendingMessageRef.current OR isLoading)
 // This prevents clearing messages while they're being sent
 // Don't redirect - wait for state to clear first
 // This MUST come after the"chat created"check to prevent clearing newly created chats
 if ((chatId || messages.length > 0) && !isSendingMessageRef.current && !isLoading) {
 pageLogger.info('Force clearing chatId on /chat page', { chatId, messageCount: messages.length });
 isClearingRef.current = true;
 resetConversation();
 previousPathnameRef.current = pathname;
 return; // Return immediately - useEffect will run again after state updates
 }

 // State is clean - nothing to do
 previousPathnameRef.current = pathname;
 return;
 }

 // Update previous pathname for next render
 previousPathnameRef.current = pathname;

 // If we're on a chat detail page but there's no chatId (after reset), redirect to /chat
 if (pathname.startsWith('/chat/') && !chatId) {
 pageLogger.info('No chatId on detail page, redirecting to /chat', { currentPath: pathname });
 router.replace('/chat');
 return;
 }

 // Only redirect if we're NOT on /chat and there's an active chat with messages
 // This prevents redirects when user explicitly wants to create a new chat
 // Triple-check pathname to ensure we're not on /chat before redirecting
 if (pathname !== '/chat' && !pathname.startsWith('/chat/') && chatId && messages.length > 0) {
 // Only redirect if we're not already on the chat detail page
 if (!pathname.startsWith(`/chat/${chatId}`)) {
 pageLogger.info('Redirecting to chat detail page', { chatId, currentPath: pathname });
 router.push(`/chat/${chatId}`);
 }
 return;
 }
 }, [user, authLoading, chatId, messages.length, router, pathname, resetConversation, isLoading, isTransitioning, pageLogger]);


 const handleExampleClick = useCallback(async (question: string): Promise<void> => {
 const trimmedQuestion = question.trim();
 if (!trimmedQuestion) {
 // Don't send if empty
 return;
 }

 // Reset conversation to start a new chat
 // Handle cases: existing chat, messages present, or coming from a specific chat page
 if (chatId || messages.length > 0 || pathname.startsWith('/chat/')) {
 await resetConversation();
 // Wait for state to clear and isLoading to reset
 // Use multiple animation frames to ensure React state has updated
 await new Promise(resolve => {
 requestAnimationFrame(() => {
 requestAnimationFrame(() => {
 setTimeout(resolve, 300);
 });
 });
 });
 }

 // Navigate to /chat if not already there (to ensure we're on new chat page)
 // Handle cases: coming from /chat/[id] or any other page
 if (pathname !== '/chat') {
 router.replace('/chat');
 // Wait for navigation to complete
 await new Promise(resolve => setTimeout(resolve, 300));
 }

 // Set flag to indicate we're sending a message
 // This prevents the useEffect from clearing the newly created chat
 isSendingMessageRef.current = true;

 // Call handleSendMessage with the question to create new chat
 // The useEffect will automatically redirect to /chat/${chatId} after chat is created
 // Await to catch any errors and ensure it completes
 try {
 await handleSendMessage(trimmedQuestion);
 } catch (error) {
 pageLogger.error('Error sending message from example click', error, { question: trimmedQuestion });
 isSendingMessageRef.current = false;
 }
 }, [handleSendMessage, chatId, messages.length, resetConversation, pathname, router, pageLogger]);

 const handleResponseFormatChange = (value: string): void => {
 const format = value as"short"|"detailed"|"adaptive";
 setResponseFormat(format);
 };

 // Off the new chat page (or with messages) there is nothing to load: clear the
 // loading flag when the page/message count changes, mirroring the effect below.
 const examplesKey = `${pathname}\u0000${messages.length}`;
 const [prevExamplesKey, setPrevExamplesKey] = useState<string | null>(null);
 if (examplesKey !== prevExamplesKey) {
 setPrevExamplesKey(examplesKey);
 if ((pathname !== '/chat' || messages.length > 0) && isLoadingExamples) {
 setIsLoadingExamples(false);
 }
 }

 // Fetch example questions on mount
 useEffect(() => {
 // Only fetch if we're on the new chat page and have no messages
 if (pathname !== '/chat' || messages.length > 0) {
 // Use fallback if no questions set yet
 if (exampleQuestions.length === 0 && !questionsSetRef.current) {
 setExampleQuestions(fallbackQuestions);
 questionsSetRef.current = true;
 }
 return;
 }

 // Only fetch once per page load
 // (loading is already false here: the flag is cleared in the same tick that
 // marks the questions as set)
 if (questionsSetRef.current) {
 return;
 }

 const fetchExamples = async (): Promise<void> => {
 try {
 setIsLoadingExamples(true);
 // Fetch a reasonable number of questions to have variety (reduced from 50+50)
 const allQuestions = await getExampleQuestions(20, 20);
 if (allQuestions && allQuestions.length > 0) {
 // Randomly shuffle and select 4 questions
 const shuffled = [...allQuestions].sort(() => Math.random() - 0.5);
 const selected = shuffled.slice(0, 4);
 setExampleQuestions(selected);
 questionsSetRef.current = true;
 } else {
 // Use fallback if API returns empty
 setExampleQuestions(fallbackQuestions);
 questionsSetRef.current = true;
 }
 } catch (error) {
 pageLogger.error('Failed to fetch example questions', { error });
 // Use fallback on error
 setExampleQuestions(fallbackQuestions);
 questionsSetRef.current = true;
 } finally {
 setIsLoadingExamples(false);
 }
 };

 fetchExamples();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [pathname, messages.length]);

 // Reset questions ref when navigating to /chat with no messages (new chat)
 useEffect(() => {
 if (pathname === '/chat' && messages.length === 0) {
 // Reset to allow fresh fetch of example questions
 questionsSetRef.current = false;
 }
 }, [pathname, messages.length]);

 const currentExamples = useMemo(
 () => (exampleQuestions.length > 0 ? exampleQuestions : fallbackQuestions).slice(0, 4),
 [exampleQuestions, fallbackQuestions]
 );

 const chatInputComponent = (
 <ChatInput
 value={inputValue}
 onChange={(value) => setInputValue(value)}
 onSubmit={(e) => {
 e?.preventDefault();
 if (inputValue.trim()) {
 // Set flag to indicate we're sending a message
 // This allows the redirect logic to work properly
 isSendingMessageRef.current = true;
 handleSendMessage(inputValue.trim());
 setInputValue("");
 }
 }}
 onStopGeneration={stopGeneration}
 isLoading={isLoading}
 placeholder="Ask a legal question"
 tools={[
 {
 id: "responseFormat",
 icon: <FileText size={16} />,
 label: "Answer length",
 type: "dropdown",
 value: responseFormat,
 onChange: handleResponseFormatChange,
 options: [
 { value: "adaptive", label: "Fit to question"},
 { value: "short", label: "Short"},
 { value: "detailed", label: "Detailed"},
 ],
 },
 ]}
 />
 );

 // Track new chat sessions (must be before any conditional returns)
 useEffect(() => {
 if (pathname === '/chat' && messages.length === 0 && !hasLoggedNewChatRef.current) {
 hasLoggedNewChatRef.current = true;
 } else if (messages.length > 0) {
 // Reset the flag when messages are added (chat started)
 hasLoggedNewChatRef.current = false;
 }
 }, [pathname, messages.length, exampleQuestions.length, fallbackQuestions, pageLogger]);

 // Show loading state while auth is loading
 if (authLoading) {
 return (
 <div className="flex flex-col h-full relative overflow-hidden">
 {/* Loading indicator */}
 <div className="flex-1 flex items-center justify-center">
 <LoadingIndicator message="Loading chat" variant="centered" size="lg" />
 </div>
 </div>
 );
 }

 // Redirect if not authenticated (handled by useEffect, but guard here too)
 if (!user) {
 return (
 <div className="flex items-center justify-center h-screen">
 <LoadingIndicator message="Loading" variant="centered"/>
 </div>
 );
 }

 return (
 <div className="flex flex-col h-full relative overflow-hidden bg-card">
 {/* Content container with AnimatePresence */}
 <AnimatePresence mode="wait">
 {!isTransitioning && (
 <motion.div
 key="chat-main"
 initial={{ opacity: 0, y: 10 }}
 animate={{ opacity: 1, y: 0 }}
 exit={{ opacity: 0, scale: 0.98 }}
 transition={{
 duration: 0.2,
 ease: [0.4, 0, 0.2, 1]
 }}
 className="flex flex-col h-full min-h-0 relative z-10"
 >
 {/* Show welcome page if we're on /chat (new chat page) */}
 {/* Show ChatInterface only if we have a valid chat (chatId AND messages) AND we're NOT on /chat */}
 {/* This handles both cases:
 1. New Chat button: pathname === '/chat' → always show welcome page
 2. Card click: creates chat → redirects to /chat/${chatId} → shows ChatInterface */}
 {pathname === '/chat' || !chatId || messages.length === 0 ? (
 <PageContainer width="narrow" fillViewport className="pt-6 sm:pt-16">
 <header className="flex flex-col gap-2">
 <Headline as="h1">Ask about case law</Headline>
 <p className="text-[15px] leading-6 text-ink-soft">
 It searches Polish and England and Wales judgments and cites the ones it uses.
 </p>
 </header>

 {chatInputComponent}

 <section aria-labelledby="chat-examples-title" className="flex flex-col gap-3">
 <h2 id="chat-examples-title" className="text-sm font-medium text-ink-soft">
 Try a question
 </h2>
 <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
 {isLoadingExamples
 ? Array.from({ length: 4 }).map((_, index) => (
 <li key={index} aria-hidden className="h-20 animate-pulse rounded-lg border border-border bg-muted motion-reduce:animate-none" />
 ))
 : currentExamples.map((question) => (
 <li key={question}>
 <button
 type="button"
 onClick={() => handleExampleClick(question)}
 className="flex h-full min-h-20 w-full items-start rounded-lg border border-border bg-card px-4 py-3 text-left text-sm leading-5 text-foreground transition-[background-color,border-color,transform] duration-150 ease-out-editorial hover:border-rule-strong hover:bg-muted/60 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 <span className="line-clamp-3">{question}</span>
 </button>
 </li>
 ))}
 </ul>
 </section>
 </PageContainer>
 ) : (
 // Render ChatInterface when there are messages AND we have a chatId (or are on a chat detail page)
 <div className="flex-1 min-h-0">
 <ChatInterface />
 </div>
 )}
 </motion.div>
 )}
 </AnimatePresence>
 </div>
 );
}
