import { useState, useEffect } from 'react';
import { ArrowLeft, Moon, Send, Sun, X } from 'lucide-react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { Dialog } from '@headlessui/react';
import { getStoredSession } from '../../utils/authToken';
import { startPolling } from '../../utils/poller';

interface Message {
  id: number;
  sender_id: number;
  sender_role: string;
  recipient_id: number;
  content: string;
  read_at: string | null;
  created_at?: string;
  createdAt?: string;
  senderName: string;
}

interface Conversation {
  matchId: number;
  matchStatus: string;
  otherPerson: {
    id: number;
    name: string;
    email: string;
    role: string;
  };
  lastMessage: {
    content: string;
    createdAt: string;
    senderRole: string;
  } | null;
  unreadCount: number;
  partnerClosed?: boolean;
}

interface User {
  role: string;
}

const authHeaders = () => ({ Authorization: `Bearer ${getStoredSession()?.token}` });

const MOBILE_QUERY = '(max-width: 767px)';

// The server returns Sequelize's camelCase timestamp; accept either spelling.
const sentAt = (msg: Message) => {
  const date = new Date(msg.created_at ?? msg.createdAt ?? '');
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export default function MessagesPage() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  // The chat pop-up is for small screens only. It must never be open on a wide
  // screen: an open (even if CSS-hidden) dialog traps focus and moves the caret
  // back to the start after each keystroke, so typed text came out backwards.
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE_QUERY).matches);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    return localStorage.getItem('theme') === 'dark';
  });

  useEffect(() => {
    const media = window.matchMedia(MOBILE_QUERY);
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  // Get user info from token
  useEffect(() => {
    const session = getStoredSession();
    if (!session) {
      navigate('/');
      return;
    }
    setUser({ role: session.role });
  }, [navigate]);

  // Fetch conversations
  useEffect(() => {
    if (!user) return;
    fetchConversations();
    // Refresh every 15s, paused while the tab is hidden (keeps server load low)
    return startPolling(fetchConversations, 15_000);
  }, [user]);

  // Auto-select first conversation when available
  useEffect(() => {
    if (conversations.length > 0 && !selectedMatchId) {
      setSelectedMatchId(conversations[0].matchId);
    }
  }, [conversations, selectedMatchId]);

  const fetchConversations = async () => {
    try {
      const response = await axios.get('/api/messages/conversations/all', {
        headers: authHeaders(),
      });
      setConversations(response.data.data);

      // Get unread count
      const countResponse = await axios.get('/api/messages/unread/count', {
        headers: authHeaders(),
      });
      setUnreadCount(countResponse.data.count);
    } catch (error) {
      console.error('Error fetching conversations:', error);
    } finally {
      setLoading(false);
    }
  };

  // Fetch messages for selected conversation
  useEffect(() => {
    if (!selectedMatchId || !user) return;
    fetchMessages();
    // Refresh every 10s, paused while the tab is hidden (keeps server load low)
    return startPolling(fetchMessages, 10_000);
  }, [selectedMatchId, user]);

  const fetchMessages = async () => {
    if (!selectedMatchId) return;
    try {
      const response = await axios.get(`/api/messages/${selectedMatchId}`, {
        headers: authHeaders(),
      });
      setMessages(response.data.data);
      // Auto-scroll to bottom
      setTimeout(() => {
        const chatWindow = document.getElementById('message-list');
        if (chatWindow) chatWindow.scrollTop = chatWindow.scrollHeight;
      }, 100);
    } catch (error) {
      console.error('Error fetching messages:', error);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedMatchId || !user) return;

    setSending(true);
    try {
      // The server works out the recipient from the pairing
      await axios.post(
        '/api/messages',
        {
          match_id: selectedMatchId,
          content: newMessage,
        },
        { headers: authHeaders() }
      );

      setNewMessage('');
      await fetchMessages();
      await fetchConversations();
    } catch (error: any) {
      console.error('Error sending message:', error);
      alert(error.response?.data?.message || 'Message could not be sent. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const selectedConversation = conversations.find(c => c.matchId === selectedMatchId);
  const partnerClosed = Boolean(selectedConversation?.partnerClosed);
  const canSend = selectedConversation?.matchStatus === 'active' && !partnerClosed;
  const readOnlyNote = partnerClosed
    ? "This mentee's account has been closed. You can still read your messages."
    : 'This pairing has ended; history is read-only';

  if (loading) {
    return (
      <div className={`flex items-center justify-center h-screen ${isDarkMode ? 'bg-gray-900' : 'bg-gradient-to-br from-orange-50 to-white'}`}>
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500 mx-auto mb-4"></div>
          <p className={isDarkMode ? 'text-gray-300' : 'text-gray-600'}>Loading messages...</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex h-screen ${isDarkMode ? 'bg-gray-900' : 'bg-gray-50'}`}>
      {/* Left Panel: Conversations */}
      <div className={`w-full md:w-1/3 ${isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'} border-r flex flex-col`}>
        <div className="p-4 border-b border-gray-200 bg-gradient-to-r from-orange-400 to-orange-600 text-white flex justify-between items-center">
          <button
            onClick={() => navigate(user?.role === 'mentor' ? '/mentor/portal' : '/mentee/dashboard')}
            className="p-2 hover:bg-orange-500/30 rounded-lg transition"
            title="Back to portal"
            aria-label="Back to portal"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <h2 className="text-xl font-bold flex-1 ml-2">Messages {unreadCount > 0 && <span className="text-sm bg-red-500 px-2 py-1 rounded-full ml-2">{unreadCount}</span>}</h2>
          <button
            onClick={() => {
              setIsDarkMode(!isDarkMode);
              localStorage.setItem('theme', !isDarkMode ? 'dark' : 'light');
            }}
            className="p-2 hover:bg-orange-500/30 rounded-lg transition"
            title={isDarkMode ? 'Light Mode' : 'Dark Mode'}
          >
            {isDarkMode ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 ? (
            <div className={`p-4 text-center ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
              <p>No conversations yet</p>
            </div>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.matchId}
                onClick={() => {
                  setSelectedMatchId(conv.matchId);
                  setMobileChatOpen(true);
                }}
                className={`p-4 border-b cursor-pointer transition ${
                  isDarkMode ? 'border-gray-700 hover:bg-gray-700' : 'border-gray-100 hover:bg-gray-50'
                } ${
                  selectedMatchId === conv.matchId
                    ? isDarkMode ? 'bg-orange-900/30 border-l-4 border-l-orange-500' : 'bg-orange-50 border-l-4 border-l-orange-500'
                    : ''
                }`}
              >
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <h3 className={`font-semibold ${isDarkMode ? 'text-gray-100' : 'text-gray-800'}`}>{conv.otherPerson.name}</h3>
                    <p className={`text-sm ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                      {conv.otherPerson.role}{conv.matchStatus !== 'active' && ` · ${conv.matchStatus}`}
                    </p>
                    {conv.lastMessage && (
                      <p className={`text-sm truncate mt-1 ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>{conv.lastMessage.content}</p>
                    )}
                  </div>
                  {conv.unreadCount > 0 && (
                    <span className="ml-2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold">
                      {conv.unreadCount}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Right Panel: Chat */}
      <div className={`hidden md:flex md:w-2/3 flex-col ${isDarkMode ? 'bg-gray-800' : 'bg-white'}`}>
        {selectedMatchId ? (
          <>
            {/* Chat Header */}
            <div className="p-4 border-b border-gray-200 bg-gradient-to-r from-orange-400 to-orange-600 text-white">
              {conversations.find(c => c.matchId === selectedMatchId) && (
                <h2 className="text-lg font-bold">
                  {conversations.find(c => c.matchId === selectedMatchId)?.otherPerson.name}
                </h2>
              )}
            </div>

            {/* Messages */}
            <div id="message-list" className={`flex-1 overflow-y-auto p-4 space-y-4 ${isDarkMode ? 'bg-gray-800' : 'bg-white'}`}>
              {messages.length === 0 ? (
                <div className={`flex items-center justify-center h-full text-center ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                  <p>No messages yet. Start the conversation!</p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isOwn = msg.sender_role === user?.role;
                  const senderName = msg.senderName;

                  return (
                    <div key={msg.id} className={`flex ${isOwn ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-xs lg:max-w-md px-4 py-2 rounded-lg ${
                          isOwn
                            ? 'bg-orange-500 text-white rounded-br-none'
                            : isDarkMode ? 'bg-gray-700 text-gray-100 rounded-bl-none' : 'bg-gray-200 text-gray-900 rounded-bl-none'
                        }`}
                      >
                        {!isOwn && <p className="text-xs font-semibold mb-1 opacity-70">{senderName}</p>}
                        <p className="text-sm break-words">{msg.content}</p>
                        <p className="text-xs opacity-70 mt-1">
                          {sentAt(msg)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Message Input */}
            <form onSubmit={handleSendMessage} className={`p-4 border-t flex-shrink-0 ${isDarkMode ? 'border-gray-700 bg-gray-700' : 'border-gray-200 bg-gray-50'}`}>
              <div className="flex gap-2">
                <textarea
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder={canSend ? 'Type a message...' : readOnlyNote}
                  disabled={!canSend}
                  autoFocus
                  rows={2}
                  className={`flex-1 px-4 py-3 border-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-200 text-base resize-none ${
                    isDarkMode
                      ? 'bg-gray-600 border-gray-500 text-gray-100 placeholder-gray-400 focus:border-orange-500'
                      : 'bg-white border-gray-300 text-gray-900 focus:border-orange-500'
                  }`}
                />
                <button
                  type="submit"
                  disabled={sending || !newMessage.trim() || !canSend}
                  className="px-6 py-3 bg-orange-500 text-white rounded-lg hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed transition font-semibold flex items-center gap-2"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {sending ? 'Sending...' : 'Send'}
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className={`flex items-center justify-center h-full flex-col gap-4 ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
            <p className="text-lg">Select a conversation to start messaging</p>
            <p className="text-sm">Click on any name from the left to begin</p>
          </div>
        )}
      </div>

      {/* Mobile: Chat Modal */}
      {isMobile && selectedMatchId && (
        <Dialog
          open={mobileChatOpen}
          onClose={() => setMobileChatOpen(false)}
          className="md:hidden fixed inset-0 z-50"
        >
          <div className="fixed inset-0 bg-black/25" aria-hidden="true" />
          <div className="fixed inset-0 flex items-center justify-center p-4">
            <Dialog.Panel className={`w-full h-full max-w-md rounded-lg ${isDarkMode ? 'bg-gray-800' : 'bg-white'} flex flex-col`}>
              <div className="p-4 border-b border-gray-200 bg-gradient-to-r from-orange-400 to-orange-600 text-white flex justify-between items-center">
                <h2 className="text-lg font-bold">
                  {conversations.find(c => c.matchId === selectedMatchId)?.otherPerson.name}
                </h2>
                <button
                  onClick={() => setMobileChatOpen(false)}
                  className="text-white hover:bg-orange-500/20 p-2 rounded"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div id="message-list-mobile" className={`flex-1 overflow-y-auto p-4 space-y-4 ${isDarkMode ? 'bg-gray-800' : 'bg-white'}`}>
                {messages.length === 0 ? (
                  <div className={`flex items-center justify-center h-full text-center ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                    <p>No messages yet. Start the conversation!</p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isOwn = msg.sender_role === user?.role;
                    const senderName = msg.senderName;

                    return (
                      <div key={msg.id} className={`flex ${isOwn ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-xs px-4 py-2 rounded-lg ${
                            isOwn
                              ? 'bg-orange-500 text-white rounded-br-none'
                              : isDarkMode ? 'bg-gray-700 text-gray-100 rounded-bl-none' : 'bg-gray-200 text-gray-900 rounded-bl-none'
                          }`}
                        >
                          {!isOwn && <p className="text-xs font-semibold mb-1 opacity-70">{senderName}</p>}
                          <p className="text-sm break-words">{msg.content}</p>
                          <p className="text-xs opacity-70 mt-1">
                            {sentAt(msg)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={handleSendMessage} className={`p-4 border-t flex-shrink-0 ${isDarkMode ? 'border-gray-700 bg-gray-700' : 'border-gray-200 bg-gray-50'}`}>
                <div className="flex gap-2 flex-col">
                  <textarea
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    placeholder={canSend ? 'Type a message...' : readOnlyNote}
                    disabled={!canSend}
                    rows={2}
                    className={`flex-1 px-4 py-3 border-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-200 text-base resize-none ${
                      isDarkMode
                        ? 'bg-gray-600 border-gray-500 text-gray-100 placeholder-gray-400 focus:border-orange-500'
                        : 'bg-white border-gray-300 text-gray-900 focus:border-orange-500'
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={sending || !newMessage.trim() || !canSend}
                    className="px-4 py-3 bg-orange-500 text-white rounded-lg hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed font-semibold w-full flex items-center justify-center gap-2"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    {sending ? 'Sending...' : 'Send'}
                  </button>
                </div>
              </form>
            </Dialog.Panel>
          </div>
        </Dialog>
      )}
    </div>
  );
}
