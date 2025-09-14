import React, { useState, useRef, useEffect, FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { GoogleGenAI, Chat } from '@google/genai';

// Simple markdown to HTML renderer
const SimpleMarkdown: React.FC<{ text: string }> = ({ text }) => {
  const html = text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/(\r\n|\n|\r)/g, '<br>')
    .replace(
      /(^|\s)\* (.*?)(?=<br>|$)/g,
      (match, p1, p2) => `${p1}<ul><li>${p2}</li></ul>`
    )
    .replace(/<\/ul><br><ul>/g, ''); // Join consecutive list items
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
};

interface Message {
  role: 'user' | 'model';
  text: string;
  wordCount?: number;
}

const TONES = ['Simple', 'Professional', 'Funny', 'Poetic', 'Sarcastic'];

const App: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [userInput, setUserInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chatRef = useRef<Chat | null>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Initialize the chat model
  useEffect(() => {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });

      const systemInstruction = `
        You are a specialized chatbot with two internal gatekeeping parameters: 'tone' and 'word count'.
        1. First, analyze the user's latest prompt to determine if it specifies a desired tone (e.g., 'simple', 'professional', 'funny') and/or a word count (e.g., 'in 50 words', 'a short paragraph').
        2. Construct a response that adheres to ALL specified constraints.
        3. If the user's prompt specifies a tone, your response MUST adopt that tone.
        4. If the user's prompt specifies a word count, your response MUST be approximately that many words.
        5. If both are specified, you must satisfy both.
        6. If neither is specified, answer the core question directly without any constraints.
        7. Do not mention these internal parameters or your analysis process in your response. Simply provide the final answer that adheres to the rules.
      `;

      chatRef.current = ai.chats.create({
        model: 'gemini-2.5-flash',
        config: {
          systemInstruction: systemInstruction,
        },
      });
    } catch (e) {
      console.error(e);
      setError('Failed to initialize the AI model. Please check the API key.');
    }
  }, []);

  // Auto-scroll to the latest message
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop =
        chatContainerRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!userInput.trim() || isLoading || !chatRef.current) return;

    const userMessage: Message = { role: 'user', text: userInput };
    setMessages((prev) => [...prev, userMessage]);
    setUserInput('');
    setIsLoading(true);
    setError(null);

    let modelResponse = '';
    try {
      const stream = await chatRef.current.sendMessageStream({
        message: userInput,
      });

      
      setMessages((prev) => [...prev, { role: 'model', text: '' }]);

      for await (const chunk of stream) {
        modelResponse += chunk.text;
        setMessages((prev) => {
          const newMessages = [...prev];
          newMessages[newMessages.length - 1].text = modelResponse;
          return newMessages;
        });
      }
    } catch (e) {
      console.error(e);
      const errorMessage =
        'Sorry, something went wrong. Please try again later.';
      setError(errorMessage);
       modelResponse = errorMessage;
      setMessages((prev) => {
          const newMessages = [...prev];
          newMessages[newMessages.length - 1].text = modelResponse;
          return newMessages;
        });
    } finally {
      setIsLoading(false);
      // After the stream is done, find the last model message and update its word count.
      setMessages(prev => {
          const lastMessage = prev[prev.length - 1];
          if (lastMessage && lastMessage.role === 'model' && lastMessage.text) {
              const wordCount = lastMessage.text.trim().split(/\s+/).filter(Boolean).length;
              const newMessages = [...prev];
              newMessages[newMessages.length - 1] = { ...lastMessage, wordCount };
              return newMessages;
          }
          return prev;
      });
    }
  };

  const handleToneSelect = (tone: string) => {
    setUserInput(prev => `In a ${tone.toLowerCase()} tone, ${prev}`);
    inputRef.current?.focus();
  }

  return (
    <div id="app-container" aria-live="polite">
      <header>
        <h1>Constraint-Based Chatbot</h1>
      </header>
      <main ref={chatContainerRef} aria-label="Chat history">
        {messages.length === 0 && !isLoading && (
          <div className="message model">
            <p>Hello! How can I help you today?</p>
            <p>
              Try asking me a question with a constraint, like "Explain black
              holes in a funny tone in 20 words."
            </p>
          </div>
        )}
        {messages.map((msg, index) => (
          <div key={index} className={`message ${msg.role}`} role="log">
            <SimpleMarkdown text={msg.text} />
            {msg.role === 'model' && msg.wordCount !== undefined && msg.text.trim().length > 0 && (
              <span className="word-count">{msg.wordCount} words</span>
            )}
          </div>
        ))}
      </main>
      <footer>
        <div className="tone-selector">
          {TONES.map(tone => (
            <button key={tone} onClick={() => handleToneSelect(tone)} className="tone-button" disabled={isLoading}>
              {tone}
            </button>
          ))}
        </div>
        <form onSubmit={handleSend}>
          <input
            ref={inputRef}
            type="text"
            value={userInput}
            onChange={(e) => setUserInput(e.target.value)}
            placeholder="Type your message here..."
            aria-label="Your message"
            disabled={isLoading}
          />
          <button type="submit" disabled={isLoading} aria-label="Send message">
            {isLoading ? (
              <div
                className="loading-dots"
                aria-label="AI is thinking"
                role="status"
              >
                <div className="dot1"></div>
                <div className="dot2"></div>
                <div className="dot3"></div>
              </div>
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
              </svg>
            )}
          </button>
        </form>
        {error && <p style={{ color: 'red', marginTop: '0.5rem' }}>{error}</p>}
      </footer>
    </div>
  );
};

const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<App />);
}
