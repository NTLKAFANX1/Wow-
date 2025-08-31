import { 
  type User, 
  type DeletedMessage, 
  type AfkMention, 
  type CustomCommand, 
  type Timeout,
  type Ticket,
  type SupportPoints,
  type PersistentEmbed,
  type InsertUser, 
  type InsertDeletedMessage, 
  type InsertAfkMention, 
  type InsertCustomCommand, 
  type InsertTimeout,
  type InsertTicket,
  type InsertSupportPoints,
  type InsertPersistentEmbed
} from "@shared/schema";
import { randomUUID } from "crypto";

export interface IStorage {
  // Users
  getUser(id: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, updates: Partial<User>): Promise<User | undefined>;
  
  // Deleted Messages (Snipe)
  addDeletedMessage(message: InsertDeletedMessage): Promise<DeletedMessage>;
  getLastDeletedMessage(channelId: string): Promise<DeletedMessage | undefined>;
  
  // AFK System
  setUserAFK(userId: string, afkMessage?: string): Promise<void>;
  removeUserAFK(userId: string): Promise<void>;
  getUserAFK(userId: string): Promise<User | undefined>;
  addAfkMention(mention: InsertAfkMention): Promise<AfkMention>;
  getAfkMentions(afkUserId: string): Promise<AfkMention[]>;
  clearAfkMentions(afkUserId: string): Promise<void>;
  
  // Custom Commands
  createCustomCommand(command: InsertCustomCommand): Promise<CustomCommand>;
  getCustomCommand(guildId: string, commandName: string): Promise<CustomCommand | undefined>;
  getCustomCommands(guildId: string): Promise<CustomCommand[]>;
  deleteCustomCommand(guildId: string, commandName: string): Promise<void>;
  
  // Timeouts
  addTimeout(timeout: InsertTimeout): Promise<Timeout>;
  getActiveTimeouts(guildId: string): Promise<Timeout[]>;
  expireTimeout(id: string): Promise<void>;
  
  // Tickets
  createTicket(ticket: InsertTicket): Promise<Ticket>;
  getTicket(id: string): Promise<Ticket | undefined>;
  getTicketByChannel(channelId: string): Promise<Ticket | undefined>;
  getNextTicketNumber(guildId: string, ticketType: string): Promise<number>;
  claimTicket(ticketId: string, userId: string): Promise<void>;
  setTicketAssistant(ticketId: string, assistantId: string): Promise<void>;
  closeTicket(ticketId: string): Promise<void>;
  
  // Support Points
  addSupportPoints(userId: string, guildId: string, points: number): Promise<void>;
  getSupportPoints(userId: string, guildId: string): Promise<number>;
  
  // Persistent Embeds
  addPersistentEmbed(embed: InsertPersistentEmbed): Promise<PersistentEmbed>;
  getPersistentEmbeds(guildId: string): Promise<PersistentEmbed[]>;
  removePersistentEmbed(messageId: string): Promise<void>;
}

export class MemStorage implements IStorage {
  private users: Map<string, User> = new Map();
  private deletedMessages: Map<string, DeletedMessage[]> = new Map(); // channelId -> messages
  private afkMentions: Map<string, AfkMention[]> = new Map(); // userId -> mentions
  private customCommands: Map<string, CustomCommand[]> = new Map(); // guildId -> commands
  private timeouts: Map<string, Timeout> = new Map();
  private tickets: Map<string, Ticket> = new Map(); // ticketId -> ticket
  private supportPoints: Map<string, SupportPoints> = new Map(); // userId:guildId -> points
  private persistentEmbeds: Map<string, PersistentEmbed[]> = new Map(); // guildId -> embeds

  constructor() {
    this.seedData();
  }

  private seedData() {
    // No seed data needed for bot
  }

  // User methods
  async getUser(id: string): Promise<User | undefined> {
    return this.users.get(id);
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const user: User = { 
      ...insertUser,
      discriminator: insertUser.discriminator || null,
      displayName: insertUser.displayName || null,
      afkStatus: false,
      afkMessage: null,
      afkStartTime: null,
      createdAt: new Date()
    };
    this.users.set(insertUser.id, user);
    return user;
  }

  async updateUser(id: string, updates: Partial<User>): Promise<User | undefined> {
    const user = this.users.get(id);
    if (!user) return undefined;
    
    const updated = { ...user, ...updates };
    this.users.set(id, updated);
    return updated;
  }

  // Deleted Messages methods
  async addDeletedMessage(insertMessage: InsertDeletedMessage): Promise<DeletedMessage> {
    const id = randomUUID();
    const message: DeletedMessage = {
      ...insertMessage,
      id,
      deletedAt: new Date()
    };
    
    const channelMessages = this.deletedMessages.get(insertMessage.channelId) || [];
    channelMessages.unshift(message); // Add to beginning
    
    // Keep only last 10 messages per channel
    if (channelMessages.length > 10) {
      channelMessages.splice(10);
    }
    
    this.deletedMessages.set(insertMessage.channelId, channelMessages);
    return message;
  }

  async getLastDeletedMessage(channelId: string): Promise<DeletedMessage | undefined> {
    const messages = this.deletedMessages.get(channelId);
    return messages?.[0];
  }

  // AFK System methods
  async setUserAFK(userId: string, afkMessage?: string): Promise<void> {
    let user = await this.getUser(userId);
    if (!user) {
      // Create user if doesn't exist
      user = await this.createUser({
        id: userId,
        username: 'unknown',
        displayName: 'Unknown User'
      });
    }
    
    await this.updateUser(userId, {
      afkStatus: true,
      afkMessage: afkMessage || null,
      afkStartTime: new Date()
    });
  }

  async removeUserAFK(userId: string): Promise<void> {
    await this.updateUser(userId, {
      afkStatus: false,
      afkMessage: null,
      afkStartTime: null
    });
  }

  async getUserAFK(userId: string): Promise<User | undefined> {
    const user = await this.getUser(userId);
    return user?.afkStatus ? user : undefined;
  }

  async addAfkMention(insertMention: InsertAfkMention): Promise<AfkMention> {
    const id = randomUUID();
    const mention: AfkMention = {
      ...insertMention,
      id,
      mentionedAt: new Date()
    };
    
    const mentions = this.afkMentions.get(insertMention.afkUserId) || [];
    mentions.push(mention);
    this.afkMentions.set(insertMention.afkUserId, mentions);
    
    return mention;
  }

  async getAfkMentions(afkUserId: string): Promise<AfkMention[]> {
    return this.afkMentions.get(afkUserId) || [];
  }

  async clearAfkMentions(afkUserId: string): Promise<void> {
    this.afkMentions.delete(afkUserId);
  }

  // Custom Commands methods
  async createCustomCommand(insertCommand: InsertCustomCommand): Promise<CustomCommand> {
    const id = randomUUID();
    const command: CustomCommand = {
      ...insertCommand,
      id,
      response: insertCommand.response || null,
      requiredRole: insertCommand.requiredRole || null,
      createdAt: new Date()
    };
    
    const guildCommands = this.customCommands.get(insertCommand.guildId) || [];
    guildCommands.push(command);
    this.customCommands.set(insertCommand.guildId, guildCommands);
    
    return command;
  }

  async getCustomCommand(guildId: string, commandName: string): Promise<CustomCommand | undefined> {
    const commands = this.customCommands.get(guildId) || [];
    return commands.find(cmd => cmd.commandName === commandName);
  }

  async getCustomCommands(guildId: string): Promise<CustomCommand[]> {
    return this.customCommands.get(guildId) || [];
  }

  async deleteCustomCommand(guildId: string, commandName: string): Promise<void> {
    const commands = this.customCommands.get(guildId) || [];
    const filteredCommands = commands.filter(cmd => cmd.commandName !== commandName);
    this.customCommands.set(guildId, filteredCommands);
  }

  // Timeout methods
  async addTimeout(insertTimeout: InsertTimeout): Promise<Timeout> {
    const id = randomUUID();
    const timeout: Timeout = {
      ...insertTimeout,
      id,
      reason: insertTimeout.reason || null,
      active: true,
      createdAt: new Date()
    };
    
    this.timeouts.set(id, timeout);
    return timeout;
  }

  async getActiveTimeouts(guildId: string): Promise<Timeout[]> {
    return Array.from(this.timeouts.values()).filter(
      timeout => timeout.guildId === guildId && timeout.active && new Date() < timeout.expiresAt
    );
  }

  async expireTimeout(id: string): Promise<void> {
    const timeout = this.timeouts.get(id);
    if (timeout) {
      timeout.active = false;
      this.timeouts.set(id, timeout);
    }
  }

  // Ticket methods
  async createTicket(insertTicket: InsertTicket): Promise<Ticket> {
    const id = randomUUID();
    const ticket: Ticket = {
      ...insertTicket,
      id,
      claimedBy: null,
      assistantId: null,
      status: 'open',
      createdAt: new Date(),
      closedAt: null
    };
    
    this.tickets.set(id, ticket);
    return ticket;
  }

  async getTicket(id: string): Promise<Ticket | undefined> {
    return this.tickets.get(id);
  }

  async getTicketByChannel(channelId: string): Promise<Ticket | undefined> {
    return Array.from(this.tickets.values()).find(ticket => ticket.channelId === channelId);
  }

  async getNextTicketNumber(guildId: string, ticketType: string): Promise<number> {
    const existingTickets = Array.from(this.tickets.values())
      .filter(ticket => ticket.guildId === guildId && ticket.ticketType === ticketType);
    return existingTickets.length + 1;
  }

  async claimTicket(ticketId: string, userId: string): Promise<void> {
    const ticket = this.tickets.get(ticketId);
    if (ticket) {
      ticket.claimedBy = userId;
      ticket.status = 'claimed';
      this.tickets.set(ticketId, ticket);
    }
  }

  async setTicketAssistant(ticketId: string, assistantId: string): Promise<void> {
    const ticket = this.tickets.get(ticketId);
    if (ticket) {
      ticket.assistantId = assistantId;
      this.tickets.set(ticketId, ticket);
    }
  }

  async closeTicket(ticketId: string): Promise<void> {
    const ticket = this.tickets.get(ticketId);
    if (ticket) {
      ticket.status = 'closed';
      ticket.closedAt = new Date();
      this.tickets.set(ticketId, ticket);
    }
  }

  // Support Points methods
  async addSupportPoints(userId: string, guildId: string, points: number): Promise<void> {
    const key = `${userId}:${guildId}`;
    const existing = this.supportPoints.get(key);
    
    if (existing) {
      existing.points += points;
      existing.updatedAt = new Date();
      this.supportPoints.set(key, existing);
    } else {
      const newPoints: SupportPoints = {
        id: randomUUID(),
        guildId,
        userId,
        points,
        updatedAt: new Date()
      };
      this.supportPoints.set(key, newPoints);
    }
  }

  async getSupportPoints(userId: string, guildId: string): Promise<number> {
    const key = `${userId}:${guildId}`;
    const points = this.supportPoints.get(key);
    return points?.points || 0;
  }

  // Persistent Embeds methods
  async addPersistentEmbed(insertEmbed: InsertPersistentEmbed): Promise<PersistentEmbed> {
    const id = randomUUID();
    const embed: PersistentEmbed = {
      ...insertEmbed,
      id,
      createdAt: new Date()
    };
    
    const guildEmbeds = this.persistentEmbeds.get(insertEmbed.guildId) || [];
    guildEmbeds.push(embed);
    this.persistentEmbeds.set(insertEmbed.guildId, guildEmbeds);
    
    return embed;
  }

  async getPersistentEmbeds(guildId: string): Promise<PersistentEmbed[]> {
    return this.persistentEmbeds.get(guildId) || [];
  }

  async removePersistentEmbed(messageId: string): Promise<void> {
    for (const [guildId, embeds] of this.persistentEmbeds) {
      const filtered = embeds.filter(embed => embed.messageId !== messageId);
      this.persistentEmbeds.set(guildId, filtered);
    }
  }
}

export const storage = new MemStorage();