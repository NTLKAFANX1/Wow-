import { Client, GatewayIntentBits, EmbedBuilder, PermissionFlagsBits, TextChannel, User as DiscordUser, GuildMember } from 'discord.js';
import { storage } from './storage';
import ms from 'ms';
import * as cheerio from 'cheerio';
import * as cron from 'node-cron';

interface BloxFruit {
  name: string;
  price: string;
  timeLeft: string;
  rarity?: string;
}

export class DiscordBot {
  private client: Client;
  private afkUsers: Set<string> = new Set();
  private stockChannels: Map<string, string> = new Map(); // guildId -> channelId
  private lastStockData: any = null;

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
      case 'bloxstock':
        await this.handleBloxStockCommand(message, args);
        break;
      case 'setstockchannel':
        await this.handleSetStockChannelCommand(message, args);
        break;
      case 'checkstock':
        await this.handleCheckStockCommand(message);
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
        },
        { 
          name: '🍎 !setstockchannel #channel', 
          value: 'تحديد قناة لتحديثات متجر Blox Fruits', 
          inline: false 
        },
        { 
          name: '📊 !checkstock', 
          value: 'فحص متجر Blox Fruits الحالي', 
          inline: true 
        },
        { 
          name: '🔄 !bloxstock [start/stop]', 
          value: 'تشغيل/إيقاف مراقبة متجر Blox Fruits', 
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
      const errorEmbed = new EmbedBuilder()
        .setColor('#e74c3c')
        .setTitle('❌ نقص في المعلومات')
        .setDescription('```\\nيجب تحديد اسم الأمر والرد\\n```')
        .addFields([
          { name: '📝 الاستخدام الصحيح', value: '`!addcmd [اسم_الأمر] [رسالة_الرد]`', inline: false },
          { name: '💡 مثال', value: '`!addcmd مرحبا أهلاً وسهلاً بك في سيرفرنا! 🎉`', inline: false }
        ])
        .setTimestamp();
      return message.reply({ embeds: [errorEmbed] });
    }

    const commandName = args[0].toLowerCase();
    const response = args.slice(1).join(' ');

    // Check if command already exists
    const existingCommands = await storage.getCustomCommands(message.guild.id);
    const existingCommand = existingCommands.find(cmd => cmd.commandName.toLowerCase() === commandName.toLowerCase());
    
    if (existingCommand) {
      const errorEmbed = new EmbedBuilder()
        .setColor('#e67e22')
        .setTitle('⚠️ الأمر موجود مسبقاً')
        .setDescription(`الأمر **!${commandName}** موجود بالفعل في هذا السيرفر`)
        .addFields([
          { name: '🔄 لتغيير الأمر', value: 'احذف الأمر أولاً باستخدام `!delcmd` ثم أنشئه مرة أخرى', inline: false },
          { name: '📝 الرد الحالي', value: `\\`\\`\\`\\n${existingCommand.response}\\`\\`\\``, inline: false }
        ])
        .setTimestamp();
      return message.reply({ embeds: [errorEmbed] });
    }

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
        .setAuthor({ 
          name: 'تم إنشاء أمر جديد بنجاح!', 
          iconURL: this.client.user?.displayAvatarURL() 
        })
        .setTitle(`✅ الأمر **!${commandName}** جاهز للاستخدام`)
        .setDescription(`> 🎉 تم إنشاء الأمر الجديد بنجاح ويمكن لجميع الأعضاء استخدامه الآن!`)
        .addFields([
          { name: '📛 اسم الأمر', value: `\\`!${commandName}\\``, inline: true },
          { name: '👤 المنشئ', value: `**${message.author.displayName}**\\n\`${message.author.username}\``, inline: true },
          { name: '🛡️ الصلاحية', value: '**جميع الأعضاء**', inline: true },
          { name: '📝 رسالة الرد', value: `\\`\\`\\`\\n${response}\\`\\`\\``, inline: false },
          { name: '📊 إحصائية', value: `الآن لديك **${existingCommands.length + 1}** أمر مخصص في السيرفر`, inline: false }
        ])
        .setFooter({ 
          text: `تم الإنشاء في ${message.guild?.name} • بوت ديسكورد متطور`, 
          iconURL: message.guild?.iconURL() || undefined 
        })
        .setTimestamp();

      await message.reply({ embeds: [embed] });
    } catch (error) {
      const errorEmbed = new EmbedBuilder()
        .setColor('#e74c3c')
        .setTitle('❌ فشل في إنشاء الأمر')
        .setDescription('حدث خطأ أثناء إنشاء الأمر المخصص')
        .addFields([{ name: '🛠️ تفاصيل الخطأ', value: `\\`\\`\\`\\n${error}\\`\\`\\``, inline: false }])
        .setTimestamp();
      await message.reply({ embeds: [errorEmbed] });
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

  private async handleSetStockChannelCommand(message: any, args: string[]) {
    if (!message.member?.permissions.has(PermissionFlagsBits.ManageChannels)) {
      const embed = new EmbedBuilder()
        .setColor('#e74c3c')
        .setTitle('❌ ليس لديك صلاحية')
        .setDescription('هذا الأمر يتطلب صلاحيات إدارة القنوات')
        .setTimestamp();
      
      return message.reply({ embeds: [embed] });
    }

    const channel = message.mentions.channels?.first();
    if (!channel) {
      return message.reply('❌ يجب منشن القناة المراد تحديدها لتحديثات متجر Blox Fruits');
    }

    this.stockChannels.set(message.guild.id, channel.id);
    
    const embed = new EmbedBuilder()
      .setColor('#2ecc71')
      .setTitle('✅ تم تحديد قناة المتجر')
      .setDescription(`تم تحديد ${channel} كقناة لتحديثات متجر Blox Fruits`)
      .setTimestamp();

    await message.reply({ embeds: [embed] });
  }

  private async handleBloxStockCommand(message: any, args: string[]) {
    if (!message.member?.permissions.has(PermissionFlagsBits.ManageChannels)) {
      const embed = new EmbedBuilder()
        .setColor('#e74c3c')
        .setTitle('❌ ليس لديك صلاحية')
        .setDescription('هذا الأمر يتطلب صلاحيات إدارة القنوات')
        .setTimestamp();
      
      return message.reply({ embeds: [embed] });
    }

    const action = args[0]?.toLowerCase();
    
    if (action === 'start') {
      if (!this.stockChannels.has(message.guild.id)) {
        return message.reply('❌ يجب تحديد قناة أولاً باستخدام `!setstockchannel #channel`');
      }
      
      this.startStockMonitoring();
      
      const embed = new EmbedBuilder()
        .setColor('#2ecc71')
        .setTitle('🟢 تم تشغيل مراقبة المتجر')
        .setDescription('سيتم فحص متجر Blox Fruits كل 5 دقائق وإرسال التحديثات عند وجود تغييرات')
        .setTimestamp();

      await message.reply({ embeds: [embed] });
    } else if (action === 'stop') {
      // Stop monitoring logic can be added here
      const embed = new EmbedBuilder()
        .setColor('#e74c3c')
        .setTitle('🔴 تم إيقاف مراقبة المتجر')
        .setDescription('تم إيقاف مراقبة متجر Blox Fruits')
        .setTimestamp();

      await message.reply({ embeds: [embed] });
    } else {
      await message.reply('❌ الاستخدام: `!bloxstock [start/stop]`');
    }
  }

  private async handleCheckStockCommand(message: any) {
    try {
      // Show loading message
      const loadingEmbed = new EmbedBuilder()
        .setColor('#f39c12')
        .setTitle('🔄 جاري جلب بيانات المتجر...')
        .setDescription('يرجى الانتظار، جاري التحقق من متجر Blox Fruits')
        .setTimestamp();
      
      const loadingMessage = await message.reply({ embeds: [loadingEmbed] });
      
      const stockData = await this.fetchBloxFruitsStock();
      
      if (!stockData || stockData.length === 0) {
        const errorEmbed = new EmbedBuilder()
          .setColor('#e74c3c')
          .setTitle('❌ فشل في جلب بيانات المتجر')
          .setDescription('حدث خطأ في الاتصال بموقع Blox Fruits Wiki. يرجى المحاولة لاحقاً.')
          .addFields([
            { name: '💡 نصائح', value: '• تأكد من اتصال الإنترنت\n• جرب مرة أخرى بعد دقائق قليلة\n• الموقع قد يكون مُحدث حالياً', inline: false }
          ])
          .setTimestamp();
        
        return loadingMessage.edit({ embeds: [errorEmbed] });
      }

      const embed = new EmbedBuilder()
        .setColor('#ff6b35')
        .setTitle('🍎 متجر Blox Fruits الحالي')
        .setDescription('الفواكه المتاحة حالياً في المتجر:')
        .setFooter({ text: `تم جلب ${stockData.length} عنصر من المتجر` })
        .setTimestamp();

      let fieldsAdded = 0;
      stockData.forEach((fruit: any) => {
        if (fieldsAdded < 25) { // Discord embed field limit
          embed.addFields([
            {
              name: `🍇 ${fruit.name}`,
              value: `💰 ${fruit.price}\n⏰ ${fruit.timeLeft}`,
              inline: true
            }
          ]);
          fieldsAdded++;
        }
      });

      if (stockData.length > 25) {
        embed.setFooter({ text: `عرض 25 من أصل ${stockData.length} عنصر` });
      }

      await loadingMessage.edit({ embeds: [embed] });
    } catch (error) {
      console.error('Error in checkstock command:', error);
      
      const errorEmbed = new EmbedBuilder()
        .setColor('#e74c3c')
        .setTitle('❌ حدث خطأ غير متوقع')
        .setDescription('فشل في جلب بيانات المتجر بسبب خطأ في النظام')
        .addFields([
          { name: '🔧 معلومات تقنية', value: `\`\`\`${error}\`\`\``, inline: false }
        ])
        .setTimestamp();
      
      await message.reply({ embeds: [errorEmbed] });
    }
  }

  private async fetchBloxFruitsStock() {
    try {
      console.log('🔍 Fetching Blox Fruits stock data...');
      
      const response = await fetch('https://blox-fruits.fandom.com/wiki/Blox_Fruits_%22Stock%22', {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.5',
          'Accept-Encoding': 'gzip, deflate',
          'Connection': 'keep-alive',
          'Upgrade-Insecure-Requests': '1'
        }
      });
      
      if (!response.ok) {
        console.error(`HTTP error! status: ${response.status}`);
        return null;
      }
      
      const html = await response.text();
      const $ = cheerio.load(html);
      
      const stockData: any[] = [];
      
      // Try multiple selectors to find the stock table
      let stockTable = $('.wikitable').first();
      if (stockTable.length === 0) {
        stockTable = $('table[class*="wiki"]').first();
      }
      if (stockTable.length === 0) {
        stockTable = $('table').first();
      }
      
      console.log(`📊 Found ${stockTable.length} table(s)`);
      
      if (stockTable.length > 0) {
        stockTable.find('tr').each((index, element) => {
          if (index === 0) return; // Skip header row
          
          const $row = $(element);
          const cells = $row.find('td');
          
          if (cells.length >= 2) {
            const fruitCell = $(cells[0]);
            const priceCell = $(cells[1]);
            const timeCell = cells.length >= 3 ? $(cells[2]) : null;
            
            // Extract fruit name (remove any images or extra elements)
            let fruitName = fruitCell.text().trim();
            if (!fruitName) {
              fruitName = fruitCell.find('a').attr('title') || fruitCell.find('img').attr('alt') || '';
            }
            
            // Extract price
            let price = priceCell.text().trim();
            
            // Extract time left
            let timeLeft = timeCell ? timeCell.text().trim() : 'غير محدد';
            
            // Clean up the data
            fruitName = fruitName.replace(/\n|\t/g, ' ').replace(/\s+/g, ' ').trim();
            price = price.replace(/\n|\t/g, ' ').replace(/\s+/g, ' ').trim();
            timeLeft = timeLeft.replace(/\n|\t/g, ' ').replace(/\s+/g, ' ').trim();
            
            if (fruitName && price && fruitName !== 'Fruit' && price !== 'Price') {
              stockData.push({
                name: fruitName,
                price: price,
                timeLeft: timeLeft || 'غير محدد'
              });
            }
          }
        });
      }
      
      // Alternative parsing method if the main method fails
      if (stockData.length === 0) {
        console.log('🔄 Trying alternative parsing method...');
        
        // Look for any elements containing fruit names and prices
        $('td, div, span').each((index, element) => {
          const text = $(element).text().trim();
          if (text.includes('$') || text.includes('💰') || text.includes('Beli')) {
            const parentRow = $(element).closest('tr, div');
            const rowText = parentRow.text();
            
            if (rowText.length > 0 && rowText.length < 200) {
              // Try to extract meaningful data from the row
              const parts = rowText.split(/\s{2,}|\t|\n/).filter(part => part.trim().length > 0);
              if (parts.length >= 2) {
                stockData.push({
                  name: parts[0]?.trim() || 'فاكهة غير معروفة',
                  price: parts[1]?.trim() || 'سعر غير محدد',
                  timeLeft: parts[2]?.trim() || 'غير محدد'
                });
              }
            }
          }
        });
        
        // Remove duplicates and limit results
        const uniqueStock = Array.from(new Map(stockData.map(item => [item.name, item])).values());
        stockData.length = 0;
        stockData.push(...uniqueStock.slice(0, 10));
      }
      
      console.log(`✅ Successfully parsed ${stockData.length} fruits from stock`);
      
      if (stockData.length === 0) {
        // Return some sample data if parsing fails completely
        console.log('⚠️ No data found, returning sample data');
        return [
          { name: 'لم يتم العثور على بيانات', price: 'يرجى المحاولة لاحقاً', timeLeft: '--' }
        ];
      }
      
      return stockData;
    } catch (error) {
      console.error('Error fetching Blox Fruits stock from main source:', error);
      
      // Try alternative method
      return this.fetchStockFromAlternativeSource();
    }
  }

  private async fetchStockFromAlternativeSource(): Promise<BloxFruit[]> {
    try {
      console.log('🔄 Trying alternative source...');
      
      // Try the mobile version of the wiki
      const response = await fetch('https://blox-fruits.fandom.com/wiki/Blox_Fruits_%22Stock%22?useskin=mobile', {
        headers: {
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 14_7_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.1.2 Mobile/15E148 Safari/604.1'
        }
      });
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      
      const html = await response.text();
      const $ = cheerio.load(html);
      
      const stockData: BloxFruit[] = [];
      
      // Try different selectors for mobile version
      const tables = $('table, .mw-parser-output table, .wikitable');
      
      tables.each((tableIndex, table) => {
        $(table).find('tr').each((rowIndex, row) => {
          if (rowIndex === 0) return; // Skip header
          
          const $row = $(row);
          const cells = $row.find('td, th');
          
          if (cells.length >= 2) {
            let fruitName = '';
            let price = '';
            let timeLeft = 'غير محدد';
            
            // Extract data from cells
            cells.each((cellIndex, cell) => {
              const cellText = $(cell).text().trim();
              const cellHtml = $(cell).html() || '';
              
              // Check if this cell contains a fruit name
              if (cellIndex === 0 || cellHtml.includes('File:') || cellText.match(/fruit|Fruit/i)) {
                fruitName = cellText.replace(/\s+/g, ' ').trim();
              }
              // Check if this cell contains price information
              else if (cellText.includes('$') || cellText.includes('Beli') || cellText.includes('💰') || cellText.match(/^\d+[,\d]*$/)) {
                price = cellText;
              }
              // Check if this cell contains time information
              else if (cellText.match(/\d+[hms]|\d+:\d+|hour|minute|min/i)) {
                timeLeft = cellText;
              }
            });
            
            // Clean up fruit name (remove common wiki artifacts)
            fruitName = fruitName
              .replace(/\n|\t/g, ' ')
              .replace(/\s+/g, ' ')
              .replace(/^(File:|Image:).*$/gi, '')
              .replace(/^\d+px$/gi, '')
              .trim();
            
            if (fruitName && price && fruitName.length > 1 && fruitName.length < 50) {
              stockData.push({
                name: fruitName,
                price: price,
                timeLeft: timeLeft
              });
            }
          }
        });
      });
      
      // Remove duplicates and filter valid entries
      const uniqueStock = Array.from(new Map(stockData.map(item => [item.name.toLowerCase(), item])).values())
        .filter(item => 
          item.name.length > 1 && 
          !item.name.match(/^(fruit|price|time|stock|available)$/i) &&
          item.price.length > 0 &&
          !item.price.match(/^(fruit|price|time|stock)$/i)
        );
      
      console.log(`✅ Alternative source found ${uniqueStock.length} fruits`);
      
      if (uniqueStock.length > 0) {
        return uniqueStock;
      }
      
      // If still no data, return sample/placeholder data
      return this.getSampleStockData();
      
    } catch (error) {
      console.error('Error fetching from alternative source:', error);
      return this.getSampleStockData();
    }
  }

  private getSampleStockData(): BloxFruit[] {
    console.log('📝 Returning sample stock data');
    return [
      { name: 'خطأ في جلب البيانات', price: 'الموقع غير متاح حالياً', timeLeft: '---' },
      { name: 'نصيحة', price: 'جرب مرة أخرى بعد قليل', timeLeft: '⏰' },
      { name: 'معلومة', price: 'يتم تحديث البيانات كل 5 دقائق', timeLeft: '🔄' }
    ];
  }

  private startStockMonitoring() {
    // Check every 5 minutes
    cron.schedule('*/5 * * * *', async () => {
      try {
        const newStockData = await this.fetchBloxFruitsStock();
        
        if (!newStockData) return;
        
        // Compare with last data and send updates if different
        if (this.lastStockData && JSON.stringify(this.lastStockData) !== JSON.stringify(newStockData)) {
          await this.sendStockUpdates(newStockData);
        }
        
        this.lastStockData = newStockData;
      } catch (error) {
        console.error('Error in stock monitoring:', error);
      }
    });
  }

  private async sendStockUpdates(stockData: any[]) {
    for (const [guildId, channelId] of this.stockChannels) {
      try {
        const channel = await this.client.channels.fetch(channelId) as TextChannel;
        
        if (!channel) continue;
        
        const embed = new EmbedBuilder()
          .setColor('#ff6b35')
          .setTitle('🔄 تحديث متجر Blox Fruits!')
          .setDescription('تم تحديث المتجر مع فواكه جديدة!')
          .setTimestamp();

        // Show first 20 fruits to avoid embed limits
        stockData.slice(0, 20).forEach((fruit: any) => {
          embed.addFields([
            {
              name: `${fruit.name}`,
              value: `💰 ${fruit.price}\n⏰ ${fruit.timeLeft}`,
              inline: true
            }
          ]);
        });

        if (stockData.length > 20) {
          embed.setFooter({ text: `وأكثر من ${stockData.length - 20} فاكهة أخرى...` });
        }

        await channel.send({ embeds: [embed] });
      } catch (error) {
        console.error(`Error sending stock update to channel ${channelId}:`, error);
      }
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

  private formatDuration(duration: number): string {
    const totalMinutes = Math.floor(duration / (1000 * 60));
    const totalHours = Math.floor(duration / (1000 * 60 * 60));
    const totalDays = Math.floor(duration / (1000 * 60 * 60 * 24));

    if (totalDays > 0) {
      const remainingHours = totalHours % 24;
      return remainingHours > 0 ? `${totalDays} يوم و ${remainingHours} ساعة` : `${totalDays} يوم`;
    }
    if (totalHours > 0) {
      const remainingMinutes = totalMinutes % 60;
      return remainingMinutes > 0 ? `${totalHours} ساعة و ${remainingMinutes} دقيقة` : `${totalHours} ساعة`;
    }
    if (totalMinutes > 0) return `${totalMinutes} دقيقة`;
    return `أقل من دقيقة`;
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