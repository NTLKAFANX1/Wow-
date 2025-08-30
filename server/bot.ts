import { Client, GatewayIntentBits, EmbedBuilder, PermissionFlagsBits, TextChannel, User as DiscordUser, GuildMember } from 'discord.js';
import { storage } from './storage';
import ms from 'ms';

export class DiscordBot {
  private client: Client;
  private afkUsers: Set<string> = new Set();

  constructor() {
    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildModeration
      ]
    });

    this.setupEventHandlers();
  }

  private setupEventHandlers() {
    this.client.on('ready', () => {
      console.log(`🤖 ${this.client.user?.tag} is now online!`);
      this.client.user?.setActivity('!help للمساعدة', { type: 3 });
    });

    this.client.on('messageCreate', async (message) => {
      if (message.author.bot) return;

      // Handle AFK mentions
      await this.handleAfkMentions(message);

      // Handle AFK return
      await this.handleAfkReturn(message);

      // Handle commands
      if (message.content.startsWith('!')) {
        await this.handleCommand(message);
      }
    });

    this.client.on('messageDelete', async (message) => {
      if (!message.guild || message.author?.bot) return;

      // Store deleted message for snipe
      await storage.addDeletedMessage({
        messageId: message.id,
        channelId: message.channelId,
        guildId: message.guild.id,
        authorId: message.author?.id || 'unknown',
        authorUsername: message.author?.username || 'مجهول',
        content: message.content || 'لا يوجد محتوى'
      });
    });
  }

  private async handleCommand(message: any) {
    const args = message.content.slice(1).trim().split(/ +/);
    const command = args.shift()?.toLowerCase();

    switch (command) {
      case 'snipe':
        await this.handleSnipeCommand(message);
        break;
      case 'afk':
        await this.handleAfkCommand(message, args);
        break;
      case 'help':
        await this.handleHelpCommand(message);
        break;
      default:
        // Check for custom commands
        await this.handleCustomCommand(message, command!, args);
        break;
    }
  }

  private async handleSnipeCommand(message: any) {
    try {
      const lastDeleted = await storage.getLastDeletedMessage(message.channelId);
      
      if (!lastDeleted) {
        const embed = new EmbedBuilder()
          .setColor('#ff6b6b')
          .setTitle('🔍 لا توجد رسائل محذوفة')
          .setDescription('لم يتم حذف أي رسائل في هذه القناة مؤخراً')
          .setTimestamp();
        
        return message.reply({ embeds: [embed] });
      }

      const timeAgo = this.getTimeAgo(lastDeleted.deletedAt);
      
      const embed = new EmbedBuilder()
        .setColor('#4a90e2')
        .setTitle('🎯 آخر رسالة محذوفة')
        .setDescription(`**${lastDeleted.content}**`)
        .addFields([
          { name: '👤 المرسل', value: lastDeleted.authorUsername, inline: true },
          { name: '⏰ متى', value: timeAgo, inline: true },
          { name: '📅 التاريخ', value: `<t:${Math.floor(lastDeleted.deletedAt.getTime() / 1000)}:F>`, inline: false }
        ])
        .setFooter({ text: `طلب بواسطة ${message.author.username}`, iconURL: message.author.displayAvatarURL() })
        .setTimestamp();

      await message.reply({ embeds: [embed] });
    } catch (error) {
      console.error('Snipe command error:', error);
      await message.reply('❌ حدث خطأ أثناء البحث عن الرسائل المحذوفة');
    }
  }

  private async handleAfkCommand(message: any, args: string[]) {
    try {
      const afkMessage = args.join(' ') || null;
      
      await storage.setUserAFK(message.author.id, afkMessage || undefined);
      this.afkUsers.add(message.author.id);

      // Store or update user info
      let user = await storage.getUser(message.author.id);
      if (!user) {
        await storage.createUser({
          id: message.author.id,
          username: message.author.username,
          discriminator: message.author.discriminator,
          displayName: message.author.displayName
        });
      }

      const embed = new EmbedBuilder()
        .setColor('#9b59b6')
        .setTitle('😴 وضع AFK')
        .setDescription(`**${message.author.displayName}** أنت الآن في حالة AFK`)
        .addFields([
          { 
            name: '💬 رسالة AFK', 
            value: afkMessage || 'لا توجد رسالة', 
            inline: false 
          },
          { 
            name: '⏰ بدأ في', 
            value: `<t:${Math.floor(Date.now() / 1000)}:R>`, 
            inline: true 
          }
        ])
        .setThumbnail(message.author.displayAvatarURL())
        .setFooter({ text: 'ستحصل على إشعار عند ذكرك أثناء غيابك' })
        .setTimestamp();

      await message.reply({ embeds: [embed] });
    } catch (error) {
      console.error('AFK command error:', error);
      await message.reply('❌ حدث خطأ أثناء تفعيل وضع AFK');
    }
  }

  private async handleAfkMentions(message: any) {
    const mentions = message.mentions.users;
    if (!mentions.size) return;

    for (const [userId, mentionedUser] of mentions) {
      const afkUser = await storage.getUserAFK(userId);
      if (afkUser) {
        // Add mention to tracking
        await storage.addAfkMention({
          afkUserId: userId,
          mentionerId: message.author.id,
          mentionerUsername: message.author.username,
          messageContent: message.content,
          messageId: message.id,
          channelId: message.channelId
        });

        const timeAgo = this.getTimeAgo(afkUser.afkStartTime!);
        
        const embed = new EmbedBuilder()
          .setColor('#f39c12')
          .setTitle('😴 المستخدم في وضع AFK')
          .setDescription(`**${mentionedUser.displayName}** في وضع AFK منذ ${timeAgo}`)
          .addFields([
            { 
              name: '💬 رسالة AFK', 
              value: afkUser.afkMessage || 'لا توجد رسالة', 
              inline: false 
            }
          ])
          .setThumbnail(mentionedUser.displayAvatarURL())
          .setFooter({ text: 'سيتم إشعاره عند عودته' })
          .setTimestamp();

        await message.reply({ embeds: [embed] });
      }
    }
  }

  private async handleAfkReturn(message: any) {
    const afkUser = await storage.getUserAFK(message.author.id);
    if (!afkUser) return;

    // Remove AFK status
    await storage.removeUserAFK(message.author.id);
    this.afkUsers.delete(message.author.id);

    // Get mentions while AFK
    const mentions = await storage.getAfkMentions(message.author.id);
    const afkDuration = this.getTimeAgo(afkUser.afkStartTime!);

    const embed = new EmbedBuilder()
      .setColor('#2ecc71')
      .setTitle('👋 مرحباً بعودتك!')
      .setDescription(`**${message.author.displayName}** عدت من وضع AFK`)
      .addFields([
        { 
          name: '⏰ كنت غائباً لمدة', 
          value: afkDuration, 
          inline: true 
        },
        { 
          name: '📬 عدد المنشنز', 
          value: mentions.length.toString(), 
          inline: true 
        }
      ])
      .setThumbnail(message.author.displayAvatarURL())
      .setTimestamp();

    if (mentions.length > 0) {
      const mentionList = mentions
        .slice(0, 5) // Show max 5 mentions
        .map((mention, index) => 
          `**${mention.mentionerUsername}**: [اضغط لعرض النص](https://discord.com/channels/${message.guildId}/${mention.channelId}/${mention.messageId})`
        )
        .join('\n');

      embed.addFields([
        { 
          name: '👥 منشنز أثناء غيابك', 
          value: mentionList + (mentions.length > 5 ? `\n+${mentions.length - 5} منشن إضافي` : ''), 
          inline: false 
        }
      ]);
    }

    await message.reply({ embeds: [embed] });
    await storage.clearAfkMentions(message.author.id);
  }

  private async handleHelpCommand(message: any) {
    const embed = new EmbedBuilder()
      .setColor('#3498db')
      .setTitle('🤖 أوامر البوت')
      .setDescription('قائمة بجميع الأوامر المتاحة')
      .addFields([
        { 
          name: '🎯 !snipe', 
          value: 'عرض آخر رسالة محذوفة في القناة', 
          inline: true 
        },
        { 
          name: '😴 !afk [رسالة]', 
          value: 'تفعيل وضع AFK مع رسالة اختيارية', 
          inline: true 
        },
        { 
          name: '⚡ !timeout @user [time] [reason]', 
          value: 'إعطاء مهلة زمنية للمستخدم\n`1m` = دقيقة, `1h` = ساعة, `1d` = يوم', 
          inline: false 
        },
        { 
          name: '🔨 !ban @user [reason]', 
          value: 'حظر مستخدم', 
          inline: true 
        },
        { 
          name: '👋 !kick @user [reason]', 
          value: 'طرد مستخدم', 
          inline: true 
        },
        { 
          name: '⚙️ !addcmd [name] [response]', 
          value: 'إضافة أمر مخصص', 
          inline: false 
        },
        { 
          name: '🗑️ !delcmd [name]', 
          value: 'حذف أمر مخصص', 
          inline: true 
        },
        { 
          name: '📋 !listcmds', 
          value: 'عرض جميع الأوامر المخصصة', 
          inline: true 
        }
      ])
      .setFooter({ text: 'بوت ديسكورد متطور • صنع بحب 💜' })
      .setTimestamp();

    await message.reply({ embeds: [embed] });
  }

  private async handleCustomCommand(message: any, commandName: string, args: string[]) {
    if (!message.guild) return;

    // Check for admin commands first
    if (['ban', 'kick', 'timeout', 'addcmd', 'delcmd', 'listcmds'].includes(commandName)) {
      await this.handleAdminCommand(message, commandName, args);
      return;
    }

    // Check for custom commands
    const customCommand = await storage.getCustomCommand(message.guild.id, commandName);
    if (customCommand) {
      await message.reply(customCommand.response || 'لا توجد استجابة محددة');
    }
  }

  private async handleAdminCommand(message: any, command: string, args: string[]) {
    if (!message.member?.permissions.has(PermissionFlagsBits.Administrator)) {
      const embed = new EmbedBuilder()
        .setColor('#e74c3c')
        .setTitle('❌ ليس لديك صلاحية')
        .setDescription('هذا الأمر يتطلب صلاحيات الإدارة')
        .setTimestamp();
      
      return message.reply({ embeds: [embed] });
    }

    switch (command) {
      case 'ban':
        await this.handleBanCommand(message, args);
        break;
      case 'kick':
        await this.handleKickCommand(message, args);
        break;
      case 'timeout':
        await this.handleTimeoutCommand(message, args);
        break;
      case 'addcmd':
        await this.handleAddCommandCommand(message, args);
        break;
      case 'delcmd':
        await this.handleDeleteCommandCommand(message, args);
        break;
      case 'listcmds':
        await this.handleListCommandsCommand(message);
        break;
    }
  }

  private async handleBanCommand(message: any, args: string[]) {
    const member = message.mentions.members?.first();
    if (!member) {
      return message.reply('❌ يجب منشن المستخدم المراد حظره');
    }

    const reason = args.slice(1).join(' ') || 'لا يوجد سبب محدد';

    try {
      await member.ban({ reason });
      
      const embed = new EmbedBuilder()
        .setColor('#e74c3c')
        .setTitle('🔨 تم حظر المستخدم')
        .addFields([
          { name: '👤 المستخدم', value: `${member.user.username}`, inline: true },
          { name: '🛡️ المشرف', value: `${message.author.username}`, inline: true },
          { name: '📝 السبب', value: reason, inline: false }
        ])
        .setThumbnail(member.user.displayAvatarURL())
        .setTimestamp();

      await message.reply({ embeds: [embed] });
    } catch (error) {
      await message.reply('❌ فشل في حظر المستخدم. تأكد من الصلاحيات');
    }
  }

  private async handleKickCommand(message: any, args: string[]) {
    const member = message.mentions.members?.first();
    if (!member) {
      return message.reply('❌ يجب منشن المستخدم المراد طرده');
    }

    const reason = args.slice(1).join(' ') || 'لا يوجد سبب محدد';

    try {
      await member.kick(reason);
      
      const embed = new EmbedBuilder()
        .setColor('#f39c12')
        .setTitle('👋 تم طرد المستخدم')
        .addFields([
          { name: '👤 المستخدم', value: `${member.user.username}`, inline: true },
          { name: '🛡️ المشرف', value: `${message.author.username}`, inline: true },
          { name: '📝 السبب', value: reason, inline: false }
        ])
        .setThumbnail(member.user.displayAvatarURL())
        .setTimestamp();

      await message.reply({ embeds: [embed] });
    } catch (error) {
      await message.reply('❌ فشل في طرد المستخدم. تأكد من الصلاحيات');
    }
  }

  private async handleTimeoutCommand(message: any, args: string[]) {
    const member = message.mentions.members?.first();
    if (!member) {
      return message.reply('❌ يجب منشن المستخدم المراد إعطاؤه مهلة زمنية');
    }

    const timeString = args[1];
    if (!timeString) {
      return message.reply('❌ يجب تحديد المدة (مثال: 1m, 1h, 1d)');
    }

    const duration = ms(timeString);
    if (!duration || duration > ms('28d')) {
      return message.reply('❌ مدة غير صحيحة. استخدم: 1m (دقيقة), 1h (ساعة), 1d (يوم)');
    }

    const reason = args.slice(2).join(' ') || 'لا يوجد سبب محدد';

    try {
      await member.timeout(duration, reason);
      
      // Store timeout in database
      await storage.addTimeout({
        guildId: message.guild.id,
        userId: member.id,
        moderatorId: message.author.id,
        reason,
        duration: timeString,
        expiresAt: new Date(Date.now() + duration)
      });

      const embed = new EmbedBuilder()
        .setColor('#9b59b6')
        .setTitle('⏰ تم إعطاء مهلة زمنية')
        .addFields([
          { name: '👤 المستخدم', value: `${member.user.username}`, inline: true },
          { name: '🛡️ المشرف', value: `${message.author.username}`, inline: true },
          { name: '⏲️ المدة', value: timeString, inline: true },
          { name: '📝 السبب', value: reason, inline: false },
          { name: '🏁 ينتهي في', value: `<t:${Math.floor((Date.now() + duration) / 1000)}:R>`, inline: false }
        ])
        .setThumbnail(member.user.displayAvatarURL())
        .setTimestamp();

      await message.reply({ embeds: [embed] });
    } catch (error) {
      await message.reply('❌ فشل في إعطاء مهلة زمنية. تأكد من الصلاحيات');
    }
  }

  private async handleAddCommandCommand(message: any, args: string[]) {
    if (args.length < 2) {
      return message.reply('❌ الاستخدام: `!addcmd [اسم الأمر] [الاستجابة]`');
    }

    const commandName = args[0].toLowerCase();
    const response = args.slice(1).join(' ');

    try {
      await storage.createCustomCommand({
        guildId: message.guild.id,
        commandName,
        commandType: 'custom',
        response,
        createdBy: message.author.id
      });

      const embed = new EmbedBuilder()
        .setColor('#2ecc71')
        .setTitle('✅ تم إنشاء الأمر')
        .addFields([
          { name: '📝 اسم الأمر', value: `!${commandName}`, inline: true },
          { name: '💬 الاستجابة', value: response, inline: false },
          { name: '👤 أنشئ بواسطة', value: message.author.username, inline: true }
        ])
        .setTimestamp();

      await message.reply({ embeds: [embed] });
    } catch (error) {
      await message.reply('❌ فشل في إنشاء الأمر المخصص');
    }
  }

  private async handleDeleteCommandCommand(message: any, args: string[]) {
    if (args.length < 1) {
      return message.reply('❌ الاستخدام: `!delcmd [اسم الأمر]`');
    }

    const commandName = args[0].toLowerCase();

    try {
      const existingCommand = await storage.getCustomCommand(message.guild.id, commandName);
      if (!existingCommand) {
        return message.reply('❌ الأمر غير موجود');
      }

      await storage.deleteCustomCommand(message.guild.id, commandName);

      const embed = new EmbedBuilder()
        .setColor('#e74c3c')
        .setTitle('🗑️ تم حذف الأمر')
        .addFields([
          { name: '📝 اسم الأمر', value: `!${commandName}`, inline: true },
          { name: '🗑️ حذف بواسطة', value: message.author.username, inline: true }
        ])
        .setTimestamp();

      await message.reply({ embeds: [embed] });
    } catch (error) {
      await message.reply('❌ فشل في حذف الأمر المخصص');
    }
  }

  private async handleListCommandsCommand(message: any) {
    try {
      const commands = await storage.getCustomCommands(message.guild.id);
      
      if (commands.length === 0) {
        const embed = new EmbedBuilder()
          .setColor('#f39c12')
          .setTitle('📋 الأوامر المخصصة')
          .setDescription('لا توجد أوامر مخصصة في هذا السيرفر')
          .setTimestamp();
        
        return message.reply({ embeds: [embed] });
      }

      const commandList = commands
        .map(cmd => `**!${cmd.commandName}** - ${cmd.response?.substring(0, 50)}${(cmd.response?.length || 0) > 50 ? '...' : ''}`)
        .join('\n');

      const embed = new EmbedBuilder()
        .setColor('#3498db')
        .setTitle('📋 الأوامر المخصصة')
        .setDescription(commandList)
        .setFooter({ text: `إجمالي الأوامر: ${commands.length}` })
        .setTimestamp();

      await message.reply({ embeds: [embed] });
    } catch (error) {
      await message.reply('❌ فشل في عرض الأوامر المخصصة');
    }
  }

  private getTimeAgo(date: Date): string {
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days} ${days === 1 ? 'يوم' : 'أيام'}`;
    if (hours > 0) return `${hours} ${hours === 1 ? 'ساعة' : 'ساعات'}`;
    if (minutes > 0) return `${minutes} ${minutes === 1 ? 'دقيقة' : 'دقائق'}`;
    return `${seconds} ${seconds === 1 ? 'ثانية' : 'ثواني'}`;
  }

  public async start(token: string) {
    try {
      await this.client.login(token);
    } catch (error) {
      console.error('Failed to start bot:', error);
      throw error;
    }
  }

  public getClient() {
    return this.client;
  }
}

export const bot = new DiscordBot();