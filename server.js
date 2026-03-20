/**
 * YouTube Music Player - Node.js 后端服务（简化版）
 * 直接调用 yt-dlp 命令行，无需额外的Node包
 */

const express = require('express');
const cors = require('cors');
const { exec } = require('child_process');
const axios = require('axios');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// 中间件
app.use(cors());
app.use(express.json());

// 代理配置
const PROXY = process.env.HTTP_PROXY || '';

/**
 * 执行命令的Promise封装
 */
function execPromise(command) {
    return new Promise((resolve, reject) => {
        exec(command, { timeout: 60000 }, (error, stdout, stderr) => {
            // 检查是否有 ERROR（不包括 WARNING）
            const hasError = stderr && stderr.includes('ERROR:');
            
            if (error || hasError) {
                // 不崩溃，返回错误信息让调用方处理
                resolve({ error: true, message: stderr || error.message });
            } else {
                resolve({ error: false, data: stdout.trim(), warning: stderr });
            }
        });
    });
}


/**
 * GET /search
 * 搜索YouTube视频
 */
app.get('/search', async (req, res) => {
    try {
        const { keywords } = req.query;
        
        if (!keywords) {
            return res.status(400).json({ 
                success: false, 
                message: '请提供搜索关键词' 
            });
        }

        console.log(`🔍 搜索: ${keywords}`);

        // 使用 yt-dlp 搜索
        const command = `yt-dlp --flat-playlist --print "%(id)s|%(title)s|%(channel)s|%(thumbnail)s" "ytsearch10:${keywords}" --no-download ${PROXY ? `--proxy "${PROXY}"` : ''}`;
        
		const output = await execPromise(command);

		// ========== 处理错误 ==========
		if (output.error) {
			console.error(`❌ 搜索失败: ${output.message}`);
			return res.status(500).json({ 
				success: false, 
				message: '搜索失败：' + output.message 
			});
		}

		const results = output.data.split('\n')
			.filter(line => line.includes('|'))
			.map(line => {
				const [id, title, author, thumbnail] = line.split('|');
				return { id, title, author, thumbnail };
			})
			.filter(item => item.id);


        res.json({ success: true, data: results });

    } catch (error) {
        console.error('❌ 搜索失败:', error.message);
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * GET /song/url
 * 获取视频播放URL
 */
app.get('/song/url', async (req, res) => {
    try {
        const { id } = req.query;
        
        if (!id) {
            return res.status(400).json({ 
                success: false, 
                message: '请提供视频ID' 
            });
        }

        console.log(`🎵 获取音频: ${id}`);

        // 获取最佳音频URL
        const command = `yt-dlp -f "bestaudio[ext=m4a]/bestaudio/best" -g "https://www.youtube.com/watch?v=${id}" --no-warnings ${PROXY ? `--proxy "${PROXY}"` : ''}`;
        
        const result = await execPromise(command);

        // ========== 处理错误 ==========
        if (result.error) {
            console.error(`❌ 获取失败: ${result.message}`);
            return res.status(500).json({ 
                success: false, 
                message: '无法播放：该视频格式不支持' 
            });
        }

        let audioUrl = result.data;
        
        audioUrl = audioUrl
            .replace(/[\\\r\n\t:]+/g, "")
            .replace(/https?\/+/g, "https://")
            .trim();

        if (!audioUrl) {
            return res.status(404).json({ 
                success: false, 
                message: '无法播放：获取URL失败' 
            });
        }

        res.json({ 
            success: true, 
            data: { url: audioUrl, id } 
        });

    } catch (error) {
        console.error('❌ 获取音频失败:', error.message);
        res.status(500).json({ success: false, message: '无法播放' });
    }
});


/**
 * GET /lyric
 * 歌词（YouTube不支持）
 */
app.get('/lyric', (req, res) => {
    res.json({
        success: true,
        data: { lyric: '', message: 'YouTube视频不包含歌词' }
    });
});
app.get('/song/download', async (req, res) => {
    const { id, filename } = req.query;
    if (!id || !filename) {
        return res.status(400).json({ success: false, message: '缺少参数' });
    }

    const savePath = `./cache/${filename}`;
    const command = `yt-dlp -f "bestaudio" --audio-format opus --audio-quality 24 -o "${savePath}" "https://www.youtube.com/watch?v=${id}" --no-playlist ${PROXY ? `--proxy "${PROXY}"` : ''}`;
    
    console.log(`🎵 下载音乐 [OPUS 24K]: ${id}`);
    
    const result = await execPromise(command);
    
    if (result.error) {
        console.error(`❌ 下载失败: ${result.message}`);
        return res.status(500).json({ success: false, message: '无法播放：该视频格式不支持' });
    }
    
    res.json({ success: true, path: savePath });
});



/**
 * 健康检查
 */
app.get('/', (req, res) => {
    res.json({ 
        status: 'ok', 
        message: 'YouTube Music Player API 运行中',
        endpoints: ['/search', '/song/url', '/lyric']
    });
});

app.listen(PORT, () => {
    console.log(`
🚀 服务已启动: http://localhost:${PORT}
📡 API: /search?keywords=关键词
🎵 API: /song/url?id=视频ID
    `);
});
