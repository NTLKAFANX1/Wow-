# PortfolioHub - Student Portfolio Showcase Platform

## Overview

PortfolioHub is a modern web platform designed to showcase student portfolios across various academic disciplines. The application enables students to display their work, receive AI-powered feedback, and explore exceptional portfolios from peers. Built with a full-stack TypeScript architecture, it combines a React frontend with an Express backend, featuring AI integration for portfolio analysis and recommendations.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React 18 with TypeScript using Vite for build tooling
- **Routing**: File-based routing using Wouter for lightweight client-side navigation
- **UI Components**: shadcn/ui component library built on Radix UI primitives with Tailwind CSS for styling
- **State Management**: TanStack Query (React Query) for server state management and caching
- **Styling**: Tailwind CSS with CSS custom properties for theming and responsive design

### Backend Architecture
- **Runtime**: Node.js with Express.js framework
- **Language**: TypeScript with ES modules
- **Database ORM**: Drizzle ORM for type-safe database operations
- **Database**: PostgreSQL with Neon Database serverless driver
- **Session Management**: Express sessions with PostgreSQL session store
- **Build Tool**: esbuild for production bundling

### Data Layer
- **Schema Definition**: Centralized schema in `/shared/schema.ts` using Drizzle ORM
- **Database Tables**:
  - `users`: User profiles with academic information
  - `portfolios`: Portfolio metadata, images, and AI analysis results
  - `case_studies`: Detailed project breakdowns linked to portfolios
  - `favorites`: User bookmarking system
  - `ai_analysis_requests`: AI feedback and analysis history
- **Storage Strategy**: In-memory storage implementation with seeded data for development, designed for easy migration to PostgreSQL

### Authentication & Authorization
- **Session-based Authentication**: Uses Express sessions stored in PostgreSQL
- **User Management**: Simple user creation and retrieval without complex auth flows
- **Access Control**: Basic user association for portfolios and favorites

### AI Integration
- **Provider**: OpenAI GPT-5 integration for portfolio analysis
- **Features**:
  - Portfolio analysis with scoring across visual impact, content quality, and presentation
  - Recommendation generation based on portfolio content
  - Interactive Q&A for portfolio improvement suggestions
- **Response Format**: Structured JSON responses for consistent data handling

### API Design
- **RESTful Architecture**: Standard REST endpoints for CRUD operations
- **Route Organization**: Centralized route registration in `/server/routes.ts`
- **Error Handling**: Global error middleware with structured error responses
- **Request/Response Flow**: JSON-based communication with TypeScript interfaces

### Development Workflow
- **Monorepo Structure**: Client, server, and shared code in unified workspace
- **Hot Reload**: Vite development server with Express middleware integration
- **Type Safety**: Shared TypeScript interfaces between frontend and backend
- **Database Migrations**: Drizzle Kit for schema management and migrations

### File Organization
- **Client Code**: React components, pages, and utilities in `/client/src`
- **Server Code**: Express routes, services, and storage in `/server`
- **Shared Types**: Database schema and interfaces in `/shared`
- **Configuration**: Centralized config files for build tools, TypeScript, and styling

## External Dependencies

### Core Framework Dependencies
- **React Ecosystem**: React 18, React DOM, React Router (Wouter)
- **Backend Framework**: Express.js with TypeScript support
- **Build Tools**: Vite for frontend, esbuild for backend production builds

### Database & ORM
- **Database**: Neon Database (PostgreSQL-compatible serverless)
- **ORM**: Drizzle ORM with Drizzle Kit for migrations
- **Session Store**: connect-pg-simple for PostgreSQL session storage

### UI & Styling
- **Component Library**: Radix UI primitives (@radix-ui/react-*)
- **Styling**: Tailwind CSS with PostCSS and Autoprefixer
- **Utility Libraries**: class-variance-authority, clsx for conditional styling
- **Icons**: Lucide React for consistent iconography

### State Management & Data Fetching
- **Server State**: TanStack React Query for caching and synchronization
- **Form Handling**: React Hook Form with @hookform/resolvers for validation
- **Schema Validation**: Zod with drizzle-zod for type-safe data validation

### AI & External Services
- **AI Provider**: OpenAI API for portfolio analysis and recommendations
- **Date Handling**: date-fns for date manipulation and formatting

### Development Tools
- **TypeScript**: Full-stack type safety with shared interfaces
- **Testing**: Built-in Vite testing capabilities
- **Code Quality**: ESLint-compatible setup with TypeScript configuration

### Deployment Considerations
- **Environment Variables**: DATABASE_URL for database connection, OPENAI_API_KEY for AI features
- **Static Assets**: Vite-built assets served from Express in production
- **Session Configuration**: Configurable session store for scalability