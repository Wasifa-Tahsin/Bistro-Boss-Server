const express=require('express')
const app=express()
const cors = require('cors');
const jwt = require('jsonwebtoken');
const axios = require("axios");

const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
require('dotenv').config()
const port=process.env.PORT || 5000;

// middleware
app.use(cors())
app.use(express.json())

const ZOOM_SECRET_TOKEN = process.env.ZOOM_SECRET_TOKEN;


// Load Zoom credentials from .env
const ZOOM_CLIENT_ID = process.env.ZOOM_CLIENT_ID;
const ZOOM_CLIENT_SECRET = process.env.ZOOM_CLIENT_SECRET;
const ZOOM_ACCOUNT_ID = process.env.ZOOM_ACCOUNT_ID;


const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.miz4u.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();


    const userCollection = client.db("BistroD").collection("users");
    const menuCollection = client.db("BistroD").collection("menu");
    const reviewCollection = client.db("BistroD").collection("reviews");
    const cartCollection = client.db("BistroD").collection("carts");
    

// jwt related api
app.post('/jwt',async(req,res)=>{
    const user=req.body;
    const token=jwt.sign(user,process.env.ACCESS_TOKEN_SECRET,{expiresIn:'1hr'})
    res.send({token})
})


// middlewares

const verifyToken = (req, res, next) => {
    console.log('inside verify token', req.headers.authorization);

    // Check if the Authorization header is missing
    if (!req.headers.authorization) {
        return res.status(401).send({ message: 'Unauthorized access' });
    }
    const token = req.headers.authorization.split(' ')[1];

    // Verify the token using JWT
    jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
        if (err) {
            return res.status(401).send({ message: 'Unauthorized access' });
        }
        req.decoded = decoded;  // Store the decoded data in the request object
        next();  
    });
};



// use verify admin after verify token
const verifyAdmin=async(req,res,next)=>{
const email=req.decoded.email;
const query={email:email}
const user=await userCollection.findOne(query)
const isAdmin=user?.role==='admin'
if(!isAdmin){
    return res.status(403).send({message:'forbidden access'})
}
next()

}




//    users related api
app.get('/users',verifyToken,verifyAdmin,async(req,res)=>{
    console.log(req.headers);
    const result=await userCollection.find().toArray()
    res.send(result)
})


app.get('/users/admin/:email',verifyToken,async(req,res)=>{
const email=req.params.email
if(email !==req.decoded.email){
    return res.status(403).send({message: 'forbidden access'})
}
const query={email:email}
const user=await userCollection.findOne(query)
let admin=false
if(user){
    admin=user?.role === 'admin'
}
res.send({admin})

})




app.post('/users',async(req,res)=>{
    const user=req.body

    // insert email if user doesn't exist
    // you can do this many ways(1.email unique,2.upsert,3.simple checking)
    const query={email:user.email}
    const existingUser=await userCollection.findOne(query)
    if (existingUser) {
        return res.send({message:'user already exists',insertedId:null})
    }

    const result=await userCollection.insertOne(user)
    res.send(result)
})


app.patch('/users/admin/:id',verifyToken,verifyAdmin,async(req,res)=>{
    const id=req.params.id
    const filter={_id: new ObjectId(id)}
    const updatedDoc={
       $set:{
        role:'admin'
       } 
    }

    const result=await userCollection.updateOne(filter,updatedDoc)
    res.send(result)
})


app.delete('/users/:id',verifyToken,verifyAdmin,async(req,res)=>{
    const id=req.params.id
    const query={_id: new ObjectId(id)}
    const result=await userCollection.deleteOne(query)
    res.send(result)
})




// menu related apis
    app.get('/menu',async(req,res)=>{
        const result=await menuCollection.find().toArray()
        res.send(result)
    })

    app.get('/reviews',async(req,res)=>{
        const result=await reviewCollection.find().toArray()
        res.send(result)
    })


    // carts collections

// app.get('/carts',async(req,res)=>{
//   const result=await cartCollection.insertOne(cartItem)
//   res.send(result)
// })

// carts collection
app.get('/carts',async(req,res)=>{
    const email=req.query.email
    const query={email:email}
    const result=await cartCollection.find(query).toArray()
    res.send(result)
})

    app.post('/carts',async(req,res)=>{
      const cartItem=req.body
      const result=await cartCollection.insertOne(cartItem)
      res.send(result)
    })

    


    app.delete('/carts/:id',async(req,res)=>{

        const id=req.params.id
        const query={_id: new ObjectId(id)}
        const result=await cartCollection.deleteOne(query)
        res.send(result)
    })

     // zoom
    // Webhook verification & event listener
app.post("/webhook", (req, res) => {
    const zoomSignature = req.headers["x-zm-request-timestamp"] + req.headers["x-zm-signature"];
    const expectedSignature = crypto.createHmac("sha256", ZOOM_SECRET_TOKEN).update(zoomSignature).digest("hex");

    if (expectedSignature !== req.headers["x-zm-signature"]) {
        return res.status(401).send("Unauthorized");
    }

    console.log("🔔 Zoom Webhook Event Received:", req.body.event);

    res.status(200).json({ message: "Webhook received successfully" });
});

    // / Function to get Zoom OAuth token
    const getZoomAccessToken = async () => {
        try {
            const response = await axios.post(
                "https://zoom.us/oauth/token",
                new URLSearchParams({
                    grant_type: "account_credentials",
                    account_id: ZOOM_ACCOUNT_ID,
                }),
                {
                    headers: {
                        Authorization: `Basic ${Buffer.from(
                            `${ZOOM_CLIENT_ID}:${ZOOM_CLIENT_SECRET}`
                        ).toString("base64")}`,
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                }
            );
    
            return response.data.access_token;
        } catch (error) {
            console.error("Error fetching Zoom access token:", error.response?.data || error.message);
            throw new Error("Failed to get Zoom access token");
        }
    };
    
    // API Endpoint to create a Zoom meeting
    app.post("/create-zoom-meeting", async (req, res) => {
        try {
            const accessToken = await getZoomAccessToken();
    
            const { topic, duration } = req.body;
    
            const response = await axios.post(
                "https://api.zoom.us/v2/users/me/meetings",
                {
                    topic,
                    type: 2,
                    duration,
                    settings: {
                        host_video: true,
                        participant_video: true,
                        join_before_host: true,
                    },
                },
                {
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                        "Content-Type": "application/json",
                    },
                }
            );
    
            res.json({ meetingLink: response.data.join_url });
        } catch (error) {
            console.error("Error creating Zoom meeting:", error.response?.data || error.message);
            res.status(500).json({ error: "Failed to create Zoom meeting" });
        }
    });
    


    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);


app.get('/',(req,res)=>{
    res.send('boss is sitting')
})
app.listen(port,()=>{
    console.log(`Bistro boss is sitting on port ${port}`);
})