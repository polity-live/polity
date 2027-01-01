import {
  Award,
  Image,
  Video,
  MessageSquare,
  FilePenLine,
  Workflow,
  PenTool,
  ClipboardList,
  File,
  Zap,
  Wallet,
  MessagesSquare,
  MapPin,
  Tag,
  Bell,
  AtSign,
  Presentation,
  Bookmark,
  Hash,
  BriefcaseBusiness,
  CircleDollarSign,
  Folder,
  ClipboardPenLine,
  BarChart3,
  BookOpen,
  Calendar,
  CheckSquare,
  FileText,
  ListOrdered,
  User,
  UserCheck,
  Users,
  Vote,
} from 'lucide-react';

/**
 * Returns the Lucide icon component for an entity type.
 */
export function getEntityIcon(entityType: string) {
  switch (entityType) {
    case 'group':
      return Users;
    case 'event':
      return Calendar;
    case 'agenda_item':
      return ListOrdered;
    case 'amendment':
      return FileText;
    case 'vote':
      return Vote;
    case 'election':
      return Award;
    case 'todo':
      return CheckSquare;
    case 'blog':
      return BookOpen;
    case 'user':
      return User;
    case 'image':
      return Image;
    case 'video':
      return Video;
    case 'statement':
      return MessageSquare;
    case 'change_request':
      return FilePenLine;
    case 'workflow':
      return Workflow;
    case 'studio':
      return PenTool;
    case 'agenda':
      return ClipboardList;
    case 'document':
      return File;
    case 'action':
      return Zap;
    case 'payment':
      return Wallet;
    case 'meetup':
      return MessagesSquare;
    case 'location':
      return MapPin;
    case 'tag':
      return Tag;
    case 'notification':
      return Bell;
    case 'mention':
      return AtSign;
    case 'presentation':
      return Presentation;
    case 'bookmark':
      return Bookmark;
    case 'hashtag':
      return Hash;
    case 'position':
      return BriefcaseBusiness;
    case 'transaction':
      return CircleDollarSign;
    case 'folder':
      return Folder;
    case 'survey':
      return ClipboardPenLine;
    case 'result':
      return BarChart3;
    case 'role':
      return UserCheck;
    default:
      return FileText;
  }
}
