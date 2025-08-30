import { bot } from './bot';

async function startBot() {
  console.log('🚀 Starting Discord Bot...');
  
  const token = process.env.DISCORD_BOT_TOKEN;
  
  if (!token) {
    console.error('❌ DISCORD_BOT_TOKEN is required! Please set it in your environment variables.');
    console.log('To get a Discord bot token:');
    console.log('1. Go to https://discord.com/developers/applications');
    console.log('2. Create a new application');
    console.log('3. Go to the "Bot" section');
    console.log('4. Copy the token');
    process.exit(1);
  }

  try {
    await bot.start(token);
    console.log('✅ Discord Bot started successfully!');
    console.log('📝 Available commands:');
    console.log('   !snipe - عرض آخر رسالة محذوفة');
    console.log('   !afk [message] - تفعيل وضع AFK');
    console.log('   !ban @user [reason] - حظر مستخدم');
    console.log('   !kick @user [reason] - طرد مستخدم');
    console.log('   !timeout @user [time] [reason] - إعطاء مهلة زمنية');
    console.log('   !addcmd [name] [response] - إضافة أمر مخصص');
    console.log('   !delcmd [name] - حذف أمر مخصص');
    console.log('   !listcmds - عرض الأوامر المخصصة');
    console.log('   !help - عرض المساعدة');
  } catch (error) {
    console.error('❌ Failed to start bot:', error);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\n👋 Shutting down Discord Bot...');
  bot.getClient().destroy();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n👋 Shutting down Discord Bot...');
  bot.getClient().destroy();
  process.exit(0);
});

startBot();